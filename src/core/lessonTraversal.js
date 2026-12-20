/**
 * @file src/core/lessonTraversal.js
 * @summary Recorridos de las lecciones en árbol: rutas completas en profundidad o en anchura.
 * @requires ninguna; opera sobre nodos `{ san, children }` de lessons.js.
 * @usedBy LessonsView y pruebas.
 */

/**
 * Devuelve todas las rutas completas desde la raíz hasta cada hoja, en orden DFS.
 * Cada ruta es un array de nodos del árbol (la misma referencia que usa LessonsView).
 * @param {Array<{children?: Array}>} tree Árbol de la lección.
 * @returns {Array<Array<object>>} Rutas completas de la raíz a cada hoja.
 */
export function collectLeafRoutes(tree) {
  const routes = [];
  const walk = (branches, prefix) => {
    for (const node of branches ?? []) {
      const path = [...prefix, node];
      if (node.children?.length) walk(node.children, path);
      else routes.push(path);
    }
  };
  walk(tree, []);
  return routes;
}

/**
 * Ordena las rutas completas para un recorrido en profundidad (DFS): completa una rama
 * hasta su hoja antes de volver a explorar la siguiente alternativa.
 * @param {Array<Array<object>>} routes Rutas de `collectLeafRoutes`.
 * @returns {Array<Array<object>>} Las mismas rutas en orden de descubrimiento DFS.
 */
export function depthFirstRoutes(routes) {
  return [...routes];
}

/**
 * Ordena las rutas completas para un recorrido en anchura: primero las líneas más cortas
 * (todas las alternativas de un nivel antes de profundizar) y, a igual longitud, el orden DFS.
 * @param {Array<Array<object>>} routes Rutas de `collectLeafRoutes`.
 * @returns {Array<Array<object>>} Las mismas rutas ordenadas por profundidad de hoja.
 */
export function breadthFirstRoutes(routes) {
  return routes
    .map((path, index) => ({ path, index }))
    .sort((a, b) => a.path.length - b.path.length || a.index - b.index)
    .map((entry) => entry.path);
}

/**
 * Devuelve las rutas que debe recorrer el reproductor según el modo elegido.
 * @param {Array<{children?: Array}>} tree Árbol de la lección.
 * @param {'main'|'depth'|'breadth'} mode Modo de recorrido.
 * @returns {Array<Array<object>>} Rutas completas a narrar.
 */
export function routesForMode(tree, mode = 'depth') {
  const routes = collectLeafRoutes(tree);
  if (!routes.length) return [];
  if (mode === 'main') return [routes[0]];
  if (mode === 'breadth') return breadthFirstRoutes(routes);
  return depthFirstRoutes(routes);
}

/**
 * Longitud del prefijo común entre dos rutas, comparando las referencias de nodo.
 * @param {Array<object>} a Primera ruta.
 * @param {Array<object>} b Segunda ruta.
 * @returns {number} Número de movimientos compartidos desde la raíz.
 */
export function commonPrefixLength(a, b) {
  let index = 0;
  while (index < a.length && index < b.length && a[index] === b[index]) index += 1;
  return index;
}

/**
 * Cuenta el número de líneas completas (hojas) del árbol de una lección.
 * @param {Array<{children?: Array}>} tree Árbol de la lección.
 * @returns {number} Número de variantes completas.
 */
export function leafRouteCount(tree) {
  return collectLeafRoutes(tree).length;
}
