import test from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS, getMainLine } from '../../src/core/lessons.js';
import {
  branchProbabilities,
  breadthFirstRoutes,
  collectLeafRoutes,
  commonPrefixLength,
  depthFirstRoutes,
  leafRouteCount,
  normalizeTraversalMode,
  routesForMode,
  TRAVERSAL_MODES,
} from '../../src/core/lessonTraversal.js';

function allNodes(tree) {
  const nodes = [];
  const walk = (branches) => {
    for (const node of branches ?? []) {
      nodes.push(node);
      walk(node.children);
    }
  };
  walk(tree);
  return nodes;
}

test('las rutas de lección cubren todas las ramas y terminan en hojas', () => {
  for (const lesson of LESSONS) {
    const routes = collectLeafRoutes(lesson.tree);
    assert.ok(routes.length >= 20, `${lesson.id}: pocas variantes`);
    assert.equal(leafRouteCount(lesson.tree), routes.length);
    const covered = new Set();
    for (const route of routes) {
      assert.ok(route.length > 0);
      assert.equal(route[route.length - 1].children?.length ?? 0, 0, `${lesson.id}: ruta no termina en hoja`);
      route.forEach((node) => covered.add(node));
    }
    const nodes = allNodes(lesson.tree);
    assert.equal(covered.size, nodes.length, `${lesson.id}: faltan nodos por cubrir`);
    assert.equal(new Set(routes.map((route) => route.map((node) => node.san).join(' '))).size, routes.length, `${lesson.id}: rutas duplicadas`);
  }
});

test('la primera ruta DFS coincide con la línea principal y cada modo conserva todas las variantes', () => {
  for (const lesson of LESSONS) {
    const all = collectLeafRoutes(lesson.tree);
    const depth = routesForMode(lesson.tree, 'depth');
    const breadth = routesForMode(lesson.tree, 'breadth');
    const main = routesForMode(lesson.tree, 'main');
    assert.deepEqual(depth.map((route) => route.map((node) => node.san)), all.map((route) => route.map((node) => node.san)));
    assert.equal(depth[0].map((node) => node.san).join(' '), getMainLine(lesson).join(' '));
    assert.equal(main.length, 1);
    assert.equal(main[0].map((node) => node.san).join(' '), getMainLine(lesson).join(' '));
    assert.equal(breadth.length, depth.length);
    for (let index = 1; index < breadth.length; index += 1) {
      assert.ok(breadth[index - 1].length <= breadth[index].length, `${lesson.id}: anchura no ordenada por longitud`);
    }
    assert.equal(new Set(breadth.map((route) => route.map((node) => node.san).join(' '))).size, all.length);
  }
});

test('los modos de recorrido se normalizan y mantienen las tres opciones del componente', () => {
  assert.deepEqual(TRAVERSAL_MODES, ['depth', 'breadth', 'main']);
  assert.equal(normalizeTraversalMode('breadth'), 'breadth');
  assert.equal(normalizeTraversalMode('main'), 'main');
  assert.equal(normalizeTraversalMode('desconocido'), 'depth');
});

test('el prefijo común sirve para rebobinar entre variantes', () => {
  const lesson = LESSONS[0];
  const routes = collectLeafRoutes(lesson.tree);
  assert.equal(commonPrefixLength(routes[0], routes[0]), routes[0].length);
  assert.ok(commonPrefixLength(routes[0], routes[1]) >= 1);
  assert.equal(commonPrefixLength(routes[0], []), 0);
  assert.ok(depthFirstRoutes(routes)[0] === routes[0]);
  assert.equal(breadthFirstRoutes([]).length, 0);
});


test('las probabilidades de alternativa suman 100 y respetan pesos explícitos', () => {
  const four = [0, 1, 2, 3].map(() => ({ san: 'e4', children: [] }));
  assert.deepEqual(branchProbabilities(four), [40, 30, 20, 10]);
  assert.deepEqual(branchProbabilities([{ san: 'e4' }, { san: 'd4' }]), [67, 33]);
  assert.equal(branchProbabilities([{ san: 'e4' }, { san: 'd4' }, { san: 'Nf3' }]).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(branchProbabilities([
    { san: 'e4', probability: 60 },
    { san: 'd4', probability: 25 },
    { san: 'Nf3', probability: 15 },
  ]), [60, 25, 15]);
  assert.deepEqual(branchProbabilities([]), []);
});
