import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import api from '../../api/axios';
import type { Tree, IdeaNode, IdeaDetail, Branch, TrunkValue } from '../../types';
import { LEVEL_TO_STAGE } from '../../types';
import BourGeonModal from '../modals/BourGeonModal';
import FleurModal from '../modals/FleurModal';
import FruitModal from '../modals/FruitModal';
import FeuilleModal from '../modals/FeuilleModal';
import TrunkValueModal from '../modals/TrunkValueModal';
import CreateTrunkValueModal from '../modals/CreateTrunkValueModal';
import BranchModal from '../modals/BranchModal';
import ErrorBanner from '../ui/ErrorBanner';
import TreeLegend from './TreeLegend';

interface TreeCanvasProps {
  tree: Tree | null;
  isAdmin: boolean;
  onVoteIdea: (ideaId: string, score: number) => Promise<void>;
  onAddArgument: (ideaId: string, content: string, side: 'pour' | 'contre') => Promise<void>;
  onAddAmendment: (ideaId: string, content: string) => Promise<void>;
  onPromote: (ideaId: string) => Promise<void>;
  onRequestCreate: (branchId?: string) => void;
  onDeleteIdea: (ideaId: string) => Promise<void>;
  onUpdateIdea: (ideaId: string, title: string, content: string) => Promise<void>;
  onUpdateArgument: (id: string, content: string) => Promise<void>;
  onDeleteArgument: (id: string) => Promise<void>;
  onUpdateAmendment: (id: string, content: string) => Promise<void>;
  onDeleteAmendment: (id: string) => Promise<void>;
  onCreateTrunkValue: (name: string, description: string) => Promise<void>;
  onUpdateTrunkValue: (id: string, name: string, description: string) => Promise<void>;
  onDeleteTrunkValue: (id: string) => Promise<void>;
  onUpdateBranch: (id: string, name: string, description?: string) => Promise<void>;
  onDeleteBranch: (id: string) => Promise<void>;
  requestOpenIdeaId?: string | null;
  onIdeaOpened?: () => void;
}

/* ── Palette ───────────────────────────────────────────────── */
const STAGE_COLORS: Record<string, string> = {
  bud:    '#b39ddb',
  flower: '#f48fb1',
  fruit:  '#ffcc80',
  leaf:   '#a5d6a7',
};
const DOMAIN_COLORS: Record<string, string> = {
  ecology: '#66bb6a', social: '#ef5350', economy: '#42a5f5', culture: '#ffa726',
};

type NodeStage = 'bud' | 'flower' | 'fruit' | 'leaf';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D3G = d3.Selection<SVGGElement, unknown, any, any>;

const NODE_SPACING    = 52;
const FIRST_NODE_DIST = 50;
const TIP_EXTRA       = 32;
const TRUNK_H_MIN     = 260;
const BBOX_PAD        = 60;  // marge interne de la bbox géométrique
const FOCUS_OPACITY   = 0.12;
const FOCUS_BLUR      = 4;   // px

const STAGE_ORDER: Record<string, number> = { leaf: 0, fruit: 1, flower: 2, bud: 3 };

interface Bbox { minX: number; minY: number; maxX: number; maxY: number }

function mergeBbox(a: Bbox, b: Bbox): Bbox {
  return {
    minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX),
    minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY),
  };
}

function wrapTitle(title: string, maxChars = 14): [string, string] {
  if (title.length <= maxChars) return [title, ''];
  const cut = title.lastIndexOf(' ', maxChars);
  const pos = cut > 2 ? cut : maxChars;
  const rest = title.slice(pos).trimStart();
  const line2 = rest.length > maxChars ? rest.slice(0, maxChars - 1) + '…' : rest;
  return [title.slice(0, pos), line2];
}

/* ── Shapes ────────────────────────────────────────────────── */
function budPath(r: number) {
  const tip = r * 0.9;
  return `M 0 ${-r - tip} Q ${r} ${-r * 0.3}, 0 ${r} Q ${-r} ${-r * 0.3}, 0 ${-r - tip} Z`;
}
function leafPath(r: number) {
  return `M 0 ${-r} Q ${r * 1.1} ${-r * 0.1}, 0 ${r} Q ${-r * 1.1} ${-r * 0.1}, 0 ${-r} Z`;
}

function appendNodeShape(group: D3G, stage: NodeStage, r: number, color: string, selected: boolean) {
  const stroke = selected ? '#ffffff' : 'none';
  const sw = selected ? 2 : 0;
  switch (stage) {
    case 'bud':
      group.append('path').attr('d', budPath(r))
        .attr('fill', color).attr('opacity', 0.85)
        .attr('stroke', stroke).attr('stroke-width', sw);
      break;
    case 'flower': {
      const pr = r * 0.55, pr2 = r * 0.95;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        const fx = Math.cos(a) * pr2, fy = Math.sin(a) * pr2;
        group.append('ellipse').attr('cx', fx).attr('cy', fy)
          .attr('rx', pr).attr('ry', pr * 0.6)
          .attr('transform', `rotate(${(a * 180) / Math.PI + 90},${fx},${fy})`)
          .attr('fill', color).attr('opacity', 0.82);
      }
      group.append('circle').attr('r', r * 0.35).attr('fill', '#fff9c4').attr('opacity', 0.9);
      if (selected) group.append('circle').attr('r', r * 1.1)
        .attr('fill', 'none').attr('stroke', '#fff').attr('stroke-width', 2);
      break;
    }
    case 'fruit':
      group.append('circle').attr('r', r).attr('fill', color).attr('opacity', 0.92)
        .attr('stroke', stroke).attr('stroke-width', sw);
      group.append('circle').attr('r', r * 0.4)
        .attr('cx', -r * 0.25).attr('cy', -r * 0.25)
        .attr('fill', '#fff').attr('opacity', 0.2);
      break;
    case 'leaf':
      group.append('path').attr('d', leafPath(r)).attr('fill', color).attr('opacity', 0.88)
        .attr('transform', 'rotate(35)').attr('stroke', stroke).attr('stroke-width', sw);
      group.append('line')
        .attr('x1', 0).attr('y1', -r * 0.85).attr('x2', 0).attr('y2', r * 0.85)
        .attr('stroke', 'rgba(0,0,0,0.25)').attr('stroke-width', 0.8).attr('transform', 'rotate(35)');
      break;
  }
}

function trunkPath(cx: number, cy: number, h: number) {
  const bw = 28, tw = 10;
  return [
    `M ${cx - bw} ${cy}`,
    `C ${cx - bw} ${cy - h * 0.3}, ${cx - tw} ${cy - h * 0.5}, ${cx - tw} ${cy - h}`,
    `L ${cx + tw} ${cy - h}`,
    `C ${cx + tw} ${cy - h * 0.5}, ${cx + bw} ${cy - h * 0.3}, ${cx + bw} ${cy}`,
    'Z',
  ].join(' ');
}

function bezierBranch(x1: number, y1: number, x2: number, y2: number) {
  const dy = (y2 - y1) * 0.45;
  return `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy * 0.5}, ${x2} ${y2}`;
}

function appendAddButton(tg: D3G, x: number, y: number, onClick: () => void, color = '#7e57c2') {
  const btn = tg.append('g')
    .attr('transform', `translate(${x},${y})`)
    .attr('cursor', 'pointer')
    .on('click', (e) => { e.stopPropagation(); onClick(); });
  btn.append('circle').attr('r', 9).attr('fill', color).attr('opacity', 0.85);
  btn.append('text').attr('text-anchor', 'middle').attr('dy', '0.38em')
    .attr('fill', '#fff').attr('font-size', '15px').attr('font-weight', 'bold').text('+');
  btn.on('mouseenter', function () {
    d3.select(this).select('circle').attr('opacity', 1).attr('r', 11);
  }).on('mouseleave', function () {
    d3.select(this).select('circle').attr('opacity', 0.85).attr('r', 9);
  });
}

/* ── Composant ─────────────────────────────────────────────── */
const TreeCanvas = ({
  tree, isAdmin,
  onVoteIdea, onAddArgument, onAddAmendment, onPromote, onRequestCreate,
  onDeleteIdea, onUpdateIdea, onUpdateArgument, onDeleteArgument, onUpdateAmendment, onDeleteAmendment,
  onCreateTrunkValue, onUpdateTrunkValue, onDeleteTrunkValue,
  onUpdateBranch, onDeleteBranch,
  requestOpenIdeaId, onIdeaOpened,
}: TreeCanvasProps) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [selectedDetail, setSelectedDetail] = useState<IdeaDetail | null>(null);
  const [loadingDetail, setLoadingDetail]   = useState(false);
  const [detailError, setDetailError]       = useState(false);
  const [selectedId, setSelectedId]         = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  /* ── Trunk values ────────────────────────────────────────── */
  const [selectedTrunkValue, setSelectedTrunkValue] = useState<TrunkValue | null>(null);
  const [showCreateTrunk, setShowCreateTrunk]       = useState(false);

  /* ── Branch modal ────────────────────────────────────────── */
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);

  /* ── Zoom Prezi ──────────────────────────────────────────── */
  const [focusedBranchId, setFocusedBranchId] = useState<string | null>(null);
  const focusedBranchIdRef     = useRef<string | null>(null); // id de la branche focalisée (affichage)
  const focusedRootBranchIdRef = useRef<string | null>(null); // id de la couche racine à garder visible
  const zoomRef     = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const unfocusRef  = useRef<(() => void) | null>(null);

  const zoomToGlobal = () => {
    setFocusedBranchId(null);
    focusedBranchIdRef.current = null;
    focusedRootBranchIdRef.current = null;
    unfocusRef.current?.();
    if (!svgRef.current || !zoomRef.current) return;
    d3.select(svgRef.current)
      .transition().duration(600).ease(d3.easeCubicInOut)
      .call(zoomRef.current.transform, d3.zoomIdentity);
  };

  /* Escape → retour vue globale */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focusedBranchIdRef.current) zoomToGlobal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openDetail = (idea: IdeaNode) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setSelectedId(idea.id);
    setLoadingDetail(true);
    setDetailError(false);
    setSelectedDetail(null);
    api.get<IdeaDetail>(`/ideas/${idea.id}`, { signal: ctrl.signal })
      .then(r => setSelectedDetail(r.data))
      .catch(err => { if (err.name !== 'CanceledError') setDetailError(true); })
      .finally(() => { if (!ctrl.signal.aborted) setLoadingDetail(false); });
  };

  const handlePromote = async (ideaId: string) => {
    await onPromote(ideaId);
    setSelectedDetail(null);
    setSelectedId(null);
  };

  const handleDelete = async (ideaId: string) => {
    await onDeleteIdea(ideaId);
    setSelectedDetail(null);
    setSelectedId(null);
  };

  useEffect(() => {
    if (!requestOpenIdeaId || !tree) return;
    const idea = tree.ideas.find(i => i.id === requestOpenIdeaId);
    if (idea) { openDetail(idea); onIdeaOpened?.(); }
  }, [requestOpenIdeaId]);

  /* ── Rendu principal ─────────────────────────────────────── */
  useEffect(() => {
    if (!tree || !svgRef.current) return;
    const treeData = tree;

    const width  = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    const cx = width / 2;
    const cy = Math.round(height * 0.76);

    /* Sauvegarder zoom courant (préserve la position lors de rerenders selectedId) */
    const savedTransform = zoomRef.current
      ? d3.zoomTransform(svgRef.current)
      : d3.zoomIdentity;

    const container = svgRef.current.parentElement as HTMLElement;
    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    d3.select(container).selectAll('.tree-tooltip').remove();

    /* ── Tooltip flottant ─────────────────────────────────── */
    const tipDiv = d3.select(container).append('div')
      .attr('class', 'tree-tooltip')
      .style('position', 'absolute').style('pointer-events', 'none')
      .style('background', 'rgba(18,10,4,0.92)').style('color', '#e8dfd4')
      .style('padding', '5px 10px').style('border-radius', '6px')
      .style('font-size', '12px').style('line-height', '1.45')
      .style('max-width', '220px').style('white-space', 'normal')
      .style('box-shadow', '0 2px 8px rgba(0,0,0,0.4)')
      .style('z-index', '200').style('opacity', '0')
      .style('transition', 'opacity 0.15s ease')
      .style('transform', 'translateX(-50%)');

    const showTip = (event: Event, text: string) => {
      const el = event.currentTarget as Element;
      const er = el.getBoundingClientRect();
      const cr = container.getBoundingClientRect();
      tipDiv.style('opacity', '1')
        .style('left', `${er.left - cr.left + er.width / 2}px`)
        .style('top', `${er.top - cr.top - 36}px`)
        .text(text);
    };
    const hideTip = () => tipDiv.style('opacity', '0');

    /* ── Dégradés ─────────────────────────────────────────── */
    const defs = svg.append('defs');
    const trunkGrad = defs.append('linearGradient').attr('id', 'trunk-grad')
      .attr('x1', '0%').attr('y1', '100%').attr('x2', '0%').attr('y2', '0%');
    trunkGrad.append('stop').attr('offset', '0%').attr('stop-color', '#3b2510');
    trunkGrad.append('stop').attr('offset', '100%').attr('stop-color', '#7a5c38');

    const skyGrad = defs.append('linearGradient').attr('id', 'sky-grad')
      .attr('gradientUnits', 'userSpaceOnUse')
      .attr('x1', '0').attr('y1', '0').attr('x2', '0').attr('y2', String(cy));
    skyGrad.append('stop').attr('offset', '0%').attr('stop-color', '#6bb4d4');
    skyGrad.append('stop').attr('offset', '100%').attr('stop-color', '#c9e9f7');

    const groundGrad = defs.append('linearGradient').attr('id', 'ground-grad')
      .attr('gradientUnits', 'userSpaceOnUse')
      .attr('x1', '0').attr('y1', String(cy)).attr('x2', '0').attr('y2', String(height));
    groundGrad.append('stop').attr('offset', '0%').attr('stop-color', '#8dc97c');
    groundGrad.append('stop').attr('offset', '100%').attr('stop-color', '#4a7a2e');

    /* ── Groupe zoomable ──────────────────────────────────── */
    const g = svg.append('g');
    const zoomBehavior = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.25, 6])
      .on('zoom', (e) => g.attr('transform', e.transform));
    svg.call(zoomBehavior);
    zoomRef.current = zoomBehavior;

    /* ── Arrière-plans (jamais atténués) ─────────────────── */
    const onBgClick = () => {
      if (!focusedBranchIdRef.current) return;
      setFocusedBranchId(null);
      focusedBranchIdRef.current = null;
      unfocusRef.current?.();
      d3.select(svgRef.current!)
        .transition().duration(600).ease(d3.easeCubicInOut)
        .call(zoomBehavior.transform, d3.zoomIdentity);
    };
    g.append('rect').attr('x', -100000).attr('y', -100000)
      .attr('width', 200000).attr('height', 100000 + cy)
      .attr('fill', 'url(#sky-grad)').on('click', onBgClick);
    g.append('rect').attr('x', -100000).attr('y', cy)
      .attr('width', 200000).attr('height', 100000)
      .attr('fill', 'url(#ground-grad)').on('click', onBgClick);

    /* ── Couche décorative (tronc, socle, racines) ────────── */
    const decorLayer = g.append('g').attr('data-layer', 'decor');

    decorLayer.append('ellipse').attr('cx', cx).attr('cy', cy + 16)
      .attr('rx', 120).attr('ry', 20)
      .attr('fill', '#3b2510').attr('opacity', 0.75);

    const seeds = treeData.trunkValues;
    const rootDepth = 62;
    const seedSpacing = seeds.length > 1
      ? Math.min(seeds.length * 48, 220) / (seeds.length - 1)
      : 0;

    seeds.forEach((value, i) => {
      const rx = cx + (i - (seeds.length - 1) / 2) * seedSpacing;
      const ry = cy + rootDepth;
      decorLayer.append('path')
        .attr('d', `M ${cx} ${cy + 8} C ${cx} ${cy + 35}, ${rx} ${cy + 35}, ${rx} ${ry}`)
        .attr('stroke', '#5c3818').attr('stroke-width', 2.5)
        .attr('fill', 'none').attr('opacity', 0.75).attr('stroke-linecap', 'round');

      const rootG = decorLayer.append('g').attr('cursor', 'pointer')
        .on('click', (e) => { e.stopPropagation(); setSelectedTrunkValue(value); });
      rootG.append('circle').attr('cx', rx).attr('cy', ry).attr('r', 3.5)
        .attr('fill', '#a5d6a7').attr('opacity', 0.9);
      const anchor = Math.abs(rx - cx) < 6 ? 'middle' : rx > cx ? 'start' : 'end';
      const lx = rx + (Math.abs(rx - cx) < 6 ? 0 : rx > cx ? 6 : -6);
      rootG.append('text').attr('x', lx).attr('y', ry + 14)
        .attr('text-anchor', anchor)
        .attr('fill', '#d4f0d4').attr('font-size', '10px').attr('font-weight', '500')
        .attr('stroke', 'rgba(20,50,10,0.75)').attr('stroke-width', '2.5').attr('paint-order', 'stroke fill')
        .text(value.name);
      rootG.on('mouseenter', function (event) {
        d3.select(this).select('circle').attr('r', 5.5).attr('fill', '#c8e6c9');
        showTip(event as Event, value.description ? `${value.name} — ${value.description}` : value.name);
      }).on('mouseleave', function () {
        d3.select(this).select('circle').attr('r', 3.5).attr('fill', '#a5d6a7');
        hideTip();
      });
    });

    /* Bouton + racine (admin) : à droite de la dernière racine, ou au centre si aucune */
    if (isAdmin) {
      const rightmostX = seeds.length > 0 ? cx + ((seeds.length - 1) / 2) * seedSpacing : cx;
      const addTrunkX  = seeds.length > 0 ? rightmostX + 26 : cx;
      appendAddButton(decorLayer, addTrunkX, cy + rootDepth - 20, () => setShowCreateTrunk(true), '#f5a623');
    }

    /* Layout tronc */
    const rootBranches = treeData.branches.filter(b => b.parentBranchId === null);
    const totalLevels  = Math.ceil(rootBranches.length / 2);
    const trunkH = Math.max(TRUNK_H_MIN, Math.round(Math.max(0, totalLevels - 1) * 80 / 0.70));

    decorLayer.append('path').attr('d', trunkPath(cx, cy, trunkH))
      .attr('fill', 'url(#trunk-grad)')
      .attr('filter', 'drop-shadow(0 4px 10px rgba(0,0,0,0.28))');

    /* Bouton + idée : rendu APRÈS le tronc pour ne pas être caché par lui */
    appendAddButton(decorLayer, cx, cy - 30, () => onRequestCreate(undefined));

    /* ── Helper : transitions focus/unfocus ───────────────── */
    const applyFocus = (focusedId: string) => {
      /* Atténuer décor + idées tronc */
      g.selectAll<SVGGElement, unknown>('[data-layer="decor"], [data-layer="trunk-ideas"]')
        .transition().duration(600).ease(d3.easeCubicInOut)
        .style('opacity', String(FOCUS_OPACITY))
        .styleTween('filter', () => (t: number) => `blur(${t * FOCUS_BLUR}px)`);
      /* Atténuer les autres branches */
      g.selectAll<SVGGElement, unknown>('[data-layer="branch"]')
        .filter(function () { return d3.select(this).attr('data-branch-id') !== focusedId; })
        .transition().duration(600).ease(d3.easeCubicInOut)
        .style('opacity', String(FOCUS_OPACITY))
        .styleTween('filter', () => (t: number) => `blur(${t * FOCUS_BLUR}px)`);
    };

    const applyUnfocus = () => {
      g.selectAll<SVGGElement, unknown>('[data-layer]')
        .transition().duration(600).ease(d3.easeCubicInOut)
        .style('opacity', '1')
        .styleTween('filter', () => (t: number) => `blur(${(1 - t) * FOCUS_BLUR}px)`)
        .on('end', function () { d3.select(this).style('filter', null).style('opacity', null); });
    };

    /* Exposer applyUnfocus via ref (appelé par zoomToGlobal et bgClick) */
    unfocusRef.current = applyUnfocus;

    /* ── Rendu récursif : retourne la bbox géométrique ────── */
    function renderBranchAt(
      targetG: D3G,
      branch: Branch,
      attachX: number,
      attachY: number,
      angleDeg: number,
      depth: number,
      animDelay: number,
      colorFrac: number,
      rootBranchId: string,
    ): Bbox {
      const angleRad = angleDeg * (Math.PI / 180);
      const unitX    = Math.sin(angleRad);
      const unitY    = -Math.cos(angleRad);
      const side     = angleDeg >= 0 ? 1 : -1;

      const branchIdeas = treeData.ideas
        .filter(idea => idea.branchId === branch.id)
        .sort((a, b) => {
          const sa = LEVEL_TO_STAGE[a.level] ?? 'bud';
          const sb = LEVEL_TO_STAGE[b.level] ?? 'bud';
          return STAGE_ORDER[sa] - STAGE_ORDER[sb];
        });
      const ideaCount = branchIdeas.length;

      const lenMult   = [1, 0.72, 0.56][depth] ?? 0.56;
      const nodeStep  = NODE_SPACING * lenMult;
      const firstDist = FIRST_NODE_DIST * lenMult;
      const branchLength = Math.max(
        60 * lenMult,
        firstDist + Math.max(0, ideaCount - 1) * nodeStep + TIP_EXTRA * lenMult,
      );

      const bx = attachX + unitX * branchLength;
      const by = attachY + unitY * branchLength;

      /* Bbox initialisée avec les extrémités de la branche */
      let bbox: Bbox = {
        minX: Math.min(attachX, bx) - BBOX_PAD,
        maxX: Math.max(attachX, bx) + BBOX_PAD,
        minY: Math.min(attachY, by) - BBOX_PAD,
        maxY: Math.max(attachY, by) + BBOX_PAD,
      };

      const sw = depth === 0
        ? Math.max(2.5, Math.min(ideaCount * 1.2 + 3, 14))
        : Math.max(1.5, Math.min(ideaCount * 0.8 + 2.5, 9 - depth * 2));

      const branchColor = depth === 0
        ? d3.interpolateRgb('#8b6340', '#7aaa50')(colorFrac)
        : depth === 1
          ? d3.interpolateRgb('#7aaa50', '#5a9a40')(colorFrac)
          : '#4a8830';

      const pathEl = targetG.append('path')
        .attr('d', bezierBranch(attachX, attachY, bx, by))
        .attr('stroke', branchColor).attr('stroke-width', sw)
        .attr('stroke-linecap', 'round').attr('fill', 'none');
      const totalLen = (pathEl.node() as SVGPathElement).getTotalLength();
      pathEl.attr('stroke-dasharray', totalLen).attr('stroke-dashoffset', totalLen)
        .transition().duration(600).delay(animDelay * 80).ease(d3.easeCubicOut)
        .attr('stroke-dashoffset', 0);

      /* Nom de la branche — cliquable → BranchModal */
      if (depth === 0) {
        const labelAnchor = side > 0 ? 'start' : 'end';
        const labelX = cx + side * 42;
        bbox.minX = Math.min(bbox.minX, cx - 120);
        bbox.maxX = Math.max(bbox.maxX, cx + 120);
        bbox.minY = Math.min(bbox.minY, attachY - 20);
        targetG.append('text').attr('x', labelX).attr('y', attachY - 5)
          .attr('text-anchor', labelAnchor)
          .attr('fill', '#5a4030').attr('font-size', '11px').attr('font-weight', '500')
          .attr('letter-spacing', '0.3px').attr('cursor', 'pointer')
          .attr('stroke', 'rgba(255,252,245,0.9)').attr('stroke-width', '3').attr('paint-order', 'stroke fill')
          .text(branch.name)
          .on('click', (e) => { e.stopPropagation(); setSelectedBranch(branch); })
          .on('mouseenter', (e) => showTip(e, branch.description ? `${branch.name} — ${branch.description}` : branch.name))
          .on('mouseleave', hideTip);
      } else {
        const labelAnchor = side > 0 ? 'start' : 'end';
        targetG.append('text').attr('x', attachX + side * 14).attr('y', attachY - 4)
          .attr('text-anchor', labelAnchor)
          .attr('fill', '#4a5530').attr('font-size', '9px').attr('font-weight', '500')
          .attr('cursor', 'pointer')
          .attr('stroke', 'rgba(255,252,245,0.85)').attr('stroke-width', '2.5').attr('paint-order', 'stroke fill')
          .text(branch.name)
          .on('click', (e) => { e.stopPropagation(); setSelectedBranch(branch); })
          .on('mouseenter', (e) => showTip(e, branch.description ? `${branch.name} — ${branch.description}` : branch.name))
          .on('mouseleave', hideTip);
      }

      const pathNode = pathEl.node() as SVGPathElement;

      /* ── Nœuds idées ────────────────────────────────────── */
      branchIdeas.forEach((idea: IdeaNode, j: number) => {
        const dist   = firstDist + j * nodeStep;
        const alt    = j % 2 === 0 ? -1 : 1;
        const tFrac  = Math.min(dist / branchLength, 0.98);
        const pt     = pathNode.getPointAtLength(tFrac * totalLen);
        const nx = pt.x, ny = pt.y;

        const stage      = (LEVEL_TO_STAGE[idea.level] ?? 'bud') as NodeStage;
        const baseColor  = DOMAIN_COLORS[idea.domain] ?? STAGE_COLORS[stage];
        const radius     = 7 + idea.voteCount * 0.5;
        const isSelected = selectedId === idea.id;

        /* Accumuler dans la bbox */
        bbox = mergeBbox(bbox, {
          minX: nx - radius - 70,
          maxX: nx + radius + 70,
          minY: ny - radius - 16,
          maxY: ny + radius + 16,
        });

        const nodeG = targetG.append('g')
          .attr('transform', `translate(${nx},${ny})`)
          .attr('cursor', 'pointer').attr('tabindex', '0')
          .on('click', () => openDetail(idea))
          .on('keydown', (e) => { if (e.key === 'Enter') openDetail(idea); });

        appendNodeShape(nodeG, stage, radius, baseColor, isSelected);

        const eps    = 1;
        const ptA    = pathNode.getPointAtLength(Math.max(0,        tFrac * totalLen - eps));
        const ptB    = pathNode.getPointAtLength(Math.min(totalLen, tFrac * totalLen + eps));
        const tanX   = ptB.x - ptA.x, tanY = ptB.y - ptA.y;
        const tanLen = Math.sqrt(tanX * tanX + tanY * tanY) || 1;
        const lpX    = -tanY / tanLen;
        const lpY    =  tanX / tanLen;

        const labelGap   = radius + 6;
        const lx         = alt * lpX * labelGap;
        const ly         = alt * lpY * labelGap;
        const textAnchor = Math.abs(lx) < 3 ? 'middle' : lx > 0 ? 'start' : 'end';
        const [line1, line2] = wrapTitle(idea.title);
        const lineH = 9;
        const yBase = ly + (alt < 0 ? -(line2 ? lineH : 2) : 2);

        nodeG.append('text')
          .attr('x', lx).attr('y', yBase).attr('text-anchor', textAnchor)
          .attr('fill', '#5a4030').attr('font-size', '8px')
          .attr('stroke', 'rgba(255,252,245,0.9)').attr('stroke-width', '3').attr('paint-order', 'stroke fill')
          .text(line1);
        if (line2) {
          nodeG.append('text')
            .attr('x', lx).attr('y', yBase + lineH).attr('text-anchor', textAnchor)
            .attr('fill', '#5a4030').attr('font-size', '8px')
            .attr('stroke', 'rgba(255,252,245,0.9)').attr('stroke-width', '3').attr('paint-order', 'stroke fill')
            .text(line2);
        }
        nodeG
          .on('mouseenter', function (event) {
            d3.select(this).transition().duration(150).attr('transform', `translate(${nx},${ny}) scale(1.5)`);
            showTip(event as Event, idea.title);
          })
          .on('mouseleave', function () {
            d3.select(this).transition().duration(150).attr('transform', `translate(${nx},${ny}) scale(1)`);
            hideTip();
          });
      });

      /* ── Sous-branches récursives ─────────────────────────── */
      const children = treeData.branches.filter(b => b.parentBranchId === branch.id);

      if (children.length > 0) {
        const spread = 42;
        children.forEach((child, ci) => {
          const childOffset = children.length === 1
            ? side * 22
            : (ci - (children.length - 1) / 2) * spread;
          const childBbox = renderBranchAt(
            targetG, child, bx, by,
            angleDeg + childOffset,
            depth + 1, animDelay + ci + 1, colorFrac,
            rootBranchId,
          );
          bbox = mergeBbox(bbox, childBbox);
        });
        const perpX = -unitY, perpY = unitX;
        appendAddButton(targetG, bx + perpX * side * 22, by + perpY * side * 22, () => onRequestCreate(branch.id));
      } else {
        appendAddButton(targetG, bx + unitX * 18, by + unitY * 18, () => onRequestCreate(branch.id));
      }

      /* ── Clic Prezi sur les branches de profondeur 0 et 1 ─── */
      if (depth <= 1) {
        pathEl.attr('cursor', 'pointer').on('click', (e) => {
          e.stopPropagation();
          if (focusedBranchIdRef.current === branch.id) return;

          setFocusedBranchId(branch.id);
          focusedBranchIdRef.current = branch.id;
          focusedRootBranchIdRef.current = rootBranchId;

          /* Zoom : cadrer la bbox du sous-arbre dans ~85 % du viewport */
          const bboxW = bbox.maxX - bbox.minX;
          const bboxH = bbox.maxY - bbox.minY;
          const scale = Math.min((width * 0.85) / bboxW, (height * 0.85) / bboxH, 5);
          const midX  = (bbox.minX + bbox.maxX) / 2;
          const midY  = (bbox.minY + bbox.maxY) / 2;
          const tx    = width  / 2 - scale * midX;
          const ty    = height / 2 - scale * midY;

          d3.select(svgRef.current!)
            .transition().duration(600).ease(d3.easeCubicInOut)
            .call(zoomBehavior.transform, d3.zoomIdentity.translate(tx, ty).scale(scale));

          applyFocus(rootBranchId);
        });
      }

      return bbox;
    }

    /* ── Branches racines (chacune dans sa couche) ────────── */
    rootBranches.forEach((branch, i) => {
      const side       = i % 2 === 0 ? 1 : -1;
      const levelIndex = Math.floor(i / 2);
      const levelFrac  = totalLevels > 1 ? levelIndex / (totalLevels - 1) : 0.5;
      const attachY    = cy - trunkH * (0.20 + levelFrac * 0.70);
      const attachX    = cx + side * 10;
      const angleDeg   = side * (58 - levelFrac * 32);

      const branchLayer = g.append('g')
        .attr('data-layer', 'branch')
        .attr('data-branch-id', branch.id);

      renderBranchAt(branchLayer, branch, attachX, attachY, angleDeg, 0, i, levelFrac, branch.id);
    });

    /* ── Idées sans branche (au-dessus du tronc) ─────────── */
    const trunkIdeasLayer = g.append('g').attr('data-layer', 'trunk-ideas');
    const rootIdeas = treeData.ideas.filter(idea => idea.branchId === null);
    const trunkTopY = cy - trunkH;
    rootIdeas.forEach((idea, j) => {
      const nx = cx + (j - (rootIdeas.length - 1) / 2) * 52;
      const ny = trunkTopY - 26 - j * 28;
      const stage      = (LEVEL_TO_STAGE[idea.level] ?? 'bud') as NodeStage;
      const baseColor  = DOMAIN_COLORS[idea.domain] ?? STAGE_COLORS[stage];
      const radius     = 7 + idea.voteCount * 0.5;
      const isSelected = selectedId === idea.id;

      trunkIdeasLayer.append('line')
        .attr('x1', cx).attr('y1', trunkTopY)
        .attr('x2', nx).attr('y2', ny + radius)
        .attr('stroke', '#5c4030').attr('stroke-width', 1.5).attr('opacity', 0.4);

      const nodeG = trunkIdeasLayer.append('g')
        .attr('transform', `translate(${nx},${ny})`)
        .attr('cursor', 'pointer').attr('tabindex', '0')
        .on('click', () => openDetail(idea))
        .on('keydown', (e) => { if (e.key === 'Enter') openDetail(idea); });

      appendNodeShape(nodeG, stage, radius, baseColor, isSelected);

      const labelX = nx < cx ? -(radius + 10) : (radius + 10);
      const textAnchor = nx < cx ? 'end' : 'start';
      const [rl1, rl2] = wrapTitle(idea.title);
      nodeG.append('text').attr('x', labelX).attr('y', rl2 ? -4 : 3)
        .attr('text-anchor', textAnchor).attr('fill', '#5a4030').attr('font-size', '8px')
        .attr('stroke', 'rgba(255,252,245,0.9)').attr('stroke-width', '3').attr('paint-order', 'stroke fill')
        .text(rl1);
      if (rl2) {
        nodeG.append('text').attr('x', labelX).attr('y', 5)
          .attr('text-anchor', textAnchor).attr('fill', '#5a4030').attr('font-size', '8px')
          .attr('stroke', 'rgba(255,252,245,0.9)').attr('stroke-width', '3').attr('paint-order', 'stroke fill')
          .text(rl2);
      }
      nodeG
        .on('mouseenter', function (event) {
          d3.select(this).transition().duration(150).attr('transform', `translate(${nx},${ny}) scale(1.5)`);
          showTip(event as Event, idea.title);
        })
        .on('mouseleave', function () {
          d3.select(this).transition().duration(150).attr('transform', `translate(${nx},${ny}) scale(1)`);
          hideTip();
        });
    });

    /* Restaurer zoom sauvegardé */
    svg.call(zoomBehavior.transform, savedTransform);

    /* Restaurer l'effet focus si une branche était active (ex: rerender sur selectedId) */
    if (focusedBranchIdRef.current && focusedRootBranchIdRef.current) {
      const rootId = focusedRootBranchIdRef.current;
      g.selectAll<SVGGElement, unknown>('[data-layer="decor"], [data-layer="trunk-ideas"]')
        .style('opacity', String(FOCUS_OPACITY)).style('filter', `blur(${FOCUS_BLUR}px)`);
      g.selectAll<SVGGElement, unknown>('[data-layer="branch"]')
        .filter(function () { return d3.select(this).attr('data-branch-id') !== rootId; })
        .style('opacity', String(FOCUS_OPACITY)).style('filter', `blur(${FOCUS_BLUR}px)`);
    }

  }, [tree, selectedId, isAdmin]);

  const closeModal = () => { setSelectedDetail(null); setSelectedId(null); };
  const stage = selectedDetail ? LEVEL_TO_STAGE[selectedDetail.level] : null;
  const focusedBranchName = focusedBranchId
    ? (tree?.branches.find(b => b.id === focusedBranchId)?.name ?? '')
    : '';

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <svg ref={svgRef} width="100%" height="100%" />

      {/* ── Bouton Retour Prezi ─────────────────────────────── */}
      {focusedBranchId && (
        <button
          type="button"
          onClick={zoomToGlobal}
          style={{
            position: 'absolute', top: '16px', left: '16px', zIndex: 10,
            background: 'var(--bg-panel)', border: '1px solid var(--border)',
            borderRadius: '8px', color: 'var(--text-primary)',
            padding: '8px 14px', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: '6px',
            fontSize: '13px', fontWeight: 500,
            boxShadow: '0 2px 12px rgba(0,0,0,0.14)',
          }}
          title="Revenir à la vue globale (Échap)"
        >
          ← {focusedBranchName}
        </button>
      )}

      {loadingDetail && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)', zIndex: 50 }}>
          <div className="loading-pulse" />
        </div>
      )}

      {detailError && (
        <div style={{ position: 'absolute', top: '16px', left: '50%', transform: 'translateX(-50%)', zIndex: 50, width: '320px' }}>
          <ErrorBanner message="Impossible de charger cette idée. Clique sur un autre nœud pour réessayer." onDismiss={() => setDetailError(false)} />
        </div>
      )}

      {selectedDetail && stage === 'bud'    && <BourGeonModal idea={selectedDetail} onClose={closeModal} onVote={onVoteIdea} onAddArgument={onAddArgument} onPromote={handlePromote} onDelete={handleDelete} onUpdateIdea={onUpdateIdea} onUpdateArgument={onUpdateArgument} onDeleteArgument={onDeleteArgument} />}
      {selectedDetail && stage === 'flower' && <FleurModal    idea={selectedDetail} onClose={closeModal} onVote={onVoteIdea} onAddAmendment={onAddAmendment} onPromote={handlePromote} onDelete={handleDelete} onUpdateIdea={onUpdateIdea} onUpdateAmendment={onUpdateAmendment} onDeleteAmendment={onDeleteAmendment} />}
      {selectedDetail && stage === 'fruit'  && <FruitModal    idea={selectedDetail} onClose={closeModal} onVote={onVoteIdea} onPromote={handlePromote} onDelete={handleDelete} onUpdateIdea={onUpdateIdea} />}
      {selectedDetail && stage === 'leaf'   && <FeuilleModal  idea={selectedDetail} onClose={closeModal} onDelete={handleDelete} onUpdateIdea={onUpdateIdea} />}

      {selectedBranch && (
        <BranchModal
          branch={selectedBranch}
          onClose={() => setSelectedBranch(null)}
          onUpdate={async (id, name, desc) => { await onUpdateBranch(id, name, desc); setSelectedBranch(null); }}
          onDelete={onDeleteBranch}
        />
      )}

      {selectedTrunkValue && (
        <TrunkValueModal
          trunkValue={selectedTrunkValue}
          onClose={() => setSelectedTrunkValue(null)}
          onUpdate={async (id, name, desc) => { await onUpdateTrunkValue(id, name, desc); setSelectedTrunkValue(null); }}
          onDelete={async (id) => { await onDeleteTrunkValue(id); setSelectedTrunkValue(null); }}
        />
      )}
      {showCreateTrunk && (
        <CreateTrunkValueModal
          onClose={() => setShowCreateTrunk(false)}
          onSubmit={async (name, desc) => { await onCreateTrunkValue(name, desc); setShowCreateTrunk(false); }}
        />
      )}

      <TreeLegend />
    </div>
  );
};

export default TreeCanvas;
