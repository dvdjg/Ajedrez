/**
 * @file src/ui/voiceChat.js
 * @summary Malla WebRTC de audio con señalización por la sala y controles de silencio.
 * @requires getUserMedia, RTCPeerConnection, STUN y contexto seguro.
 * @usedBy OnlineView.
 * @see docs/REFERENCIA_CODIGO.md
 */

const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

/**
 * Malla WebRTC de audio. Solo señaliza por `sendSignal`; el audio viaja P2P.
 * La usa OnlineView. Requiere getUserMedia, RTCPeerConnection y contexto seguro;
 * STUN público permite NAT sencillo, pero no sustituye a TURN en redes restrictivas.
 */
export class VoiceChat {
  constructor({ sendSignal, onState, onError } = {}) {
    this.sendSignal = sendSignal ?? (() => {});
    this.onState = onState ?? (() => {});
    this.onError = onError ?? (() => {});
    this.selfId = null;
    this.enabled = false;
    this.localStream = null;
    this.localMuted = false;
    this.peers = new Map();
    this.audioElements = new Map();
    this.remoteMuted = new Set();
    this.deafened = false;
    this.activePeerIds = [];
    this.closed = false;
  }

  setSelfId(id) {
    this.selfId = id;
  }

  async enable() {
    if (this.enabled) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.onError('unsupported');
      return false;
    }
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.enabled = true;
      this.closed = false;
      this.syncPeers(this.activePeerIds);
      this.onState();
      return true;
    } catch (error) {
      this.onError(error?.name ?? 'microphone-error');
      return false;
    }
  }

  disable() {
    this.enabled = false;
    this.closed = true;
    for (const peer of this.peers.values()) this.closePeer(peer);
    this.peers.clear();
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) track.stop();
      this.localStream = null;
    }
    for (const audio of this.audioElements.values()) audio.remove();
    this.audioElements.clear();
    this.onState();
  }

  setLocalMuted(muted) {
    this.localMuted = Boolean(muted);
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) track.enabled = !this.localMuted;
    }
    this.onState();
  }

  setDeafened(deafened) {
    this.deafened = Boolean(deafened);
    for (const audio of this.audioElements.values()) audio.muted = this.deafened;
    this.onState();
  }

  setPeerState(peerIds, mutedIds = []) {
    this.activePeerIds = [...new Set(peerIds)].filter((id) => id && id !== this.selfId);
    this.remoteMuted = new Set(mutedIds);
    for (const audio of this.audioElements.values()) audio.muted = this.deafened;
    this.syncPeers(this.activePeerIds);
  }

  /** Negocia solo los peers activos; el miembro con id menor inicia la oferta para evitar glarings. */
  syncPeers(activeIds) {
    for (const [id, peer] of this.peers) {
      if (!activeIds.includes(id)) {
        this.closePeer(peer);
        this.peers.delete(id);
      }
    }
    if (!this.enabled) return;
    const ids = [...new Set([...activeIds, ...this.peers.keys()])];
    for (const id of ids) {
      if (!activeIds.includes(id)) continue;
      const peer = this.ensurePeer(id);
      if (peer && this.selfId && this.selfId < id && !peer.offerSent) {
        this.createOffer(peer);
      }
    }
  }

  ensurePeer(peerId) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const peer = { id: peerId, pc, offerSent: false, pendingCandidates: [], audio: null };
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) pc.addTrack(track, this.localStream);
    }
    pc.onicecandidate = (event) => {
      if (event.candidate) this.sendSignal(peerId, { kind: 'candidate', candidate: event.candidate });
    };
    pc.ontrack = (event) => {
      const [stream] = event.streams;
      let audio = this.audioElements.get(peerId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.playsInline = true;
        audio.className = 'online-remote-audio';
        audio.dataset.peer = peerId;
        document.body.append(audio);
        this.audioElements.set(peerId, audio);
      }
      audio.srcObject = stream;
      audio.muted = this.deafened;
      audio.play().catch(() => {});
      peer.audio = audio;
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) {
        this.closePeer(peer);
        this.peers.delete(peerId);
      }
    };
    this.peers.set(peerId, peer);
    return peer;
  }

  async createOffer(peer) {
    if (!peer || peer.offerSent) return;
    peer.offerSent = true;
    try {
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      this.sendSignal(peer.id, { kind: 'offer', sdp: peer.pc.localDescription });
    } catch (error) {
      peer.offerSent = false;
      this.onError(error?.message ?? 'offer-error');
    }
  }

  async handleSignal(from, data) {
    if (!from || !data || this.closed) return;
    if (!this.enabled) return;
    const peer = this.ensurePeer(from);
    if (!peer) return;
    try {
      if (data.kind === 'offer' && data.sdp) {
        await peer.pc.setRemoteDescription(data.sdp);
        await this.flushCandidates(peer);
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        this.sendSignal(from, { kind: 'answer', sdp: peer.pc.localDescription });
      } else if (data.kind === 'answer' && data.sdp) {
        if (peer.pc.signalingState !== 'stable') {
          await peer.pc.setRemoteDescription(data.sdp);
          await this.flushCandidates(peer);
        }
      // Los candidatos pueden llegar antes que la descripción remota; se encolan hasta tenerla.
      } else if (data.kind === 'candidate' && data.candidate) {
        if (peer.pc.remoteDescription) {
          await peer.pc.addIceCandidate(data.candidate);
        } else {
          peer.pendingCandidates.push(data.candidate);
        }
      }
    } catch (error) {
      this.onError(error?.message ?? 'signal-error');
    }
  }

  async flushCandidates(peer) {
    const candidates = peer.pendingCandidates.splice(0);
    for (const candidate of candidates) {
      try {
        await peer.pc.addIceCandidate(candidate);
      } catch {}
    }
  }

  closePeer(peer) {
    try {
      peer.pc.close();
    } catch {}
    const audio = this.audioElements.get(peer.id);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      this.audioElements.delete(peer.id);
    }
  }

  destroy() {
    this.disable();
  }
}
