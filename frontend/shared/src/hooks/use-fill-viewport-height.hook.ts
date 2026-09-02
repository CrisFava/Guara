import { useLayoutEffect, useRef, useState } from 'react';

const SAFETY_GAP = 8;
const MIN_HEIGHT = 240;

function findScrollParent(node: HTMLElement): HTMLElement | null {
  let parent = node.parentElement;
  while (parent) {
    const overflowY = getComputedStyle(parent).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

/**
 * Mede a distância do topo do elemento até o fim do espaço disponível e
 * devolve essa altura. Cada página tem uma quantidade diferente de
 * cabeçalho/filtros acima da lista — uma altura fixa (ex.: `70vh`) fica
 * ótima em algumas páginas e estoura a viewport em outras (ex.: Library,
 * com cabeçalho mais alto).
 *
 * O "fim do espaço disponível" não é sempre `window.innerHeight`: o layout
 * já tem um container de página com scroll próprio (`overflow-y-auto` +
 * padding vertical) — se a lista tentar preencher até a borda da janela,
 * o padding-bottom desse container soma por cima e o container externo
 * acaba tendo que rolar de novo. Por isso subtraímos do limite do
 * ancestral com scroll (e do padding dele), não da janela.
 */
export function useFillViewportHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState<number>();

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;

    function recalc() {
      const scrollParent = findScrollParent(node!);
      let bottomBoundary = window.innerHeight;
      if (scrollParent) {
        const paddingBottom = parseFloat(getComputedStyle(scrollParent).paddingBottom) || 0;
        bottomBoundary = scrollParent.getBoundingClientRect().bottom - paddingBottom;
      }
      const top = node!.getBoundingClientRect().top;
      setHeight(Math.max(MIN_HEIGHT, bottomBoundary - top - SAFETY_GAP));
    }

    recalc();
    window.addEventListener('resize', recalc);
    return () => window.removeEventListener('resize', recalc);
  }, []);

  return { ref, height };
}
