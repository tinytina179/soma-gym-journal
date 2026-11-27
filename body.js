/* SOMA – anatomical body map (front + back).
   Every sub-muscle is its own <path> with its own id (e.g. f-biceps-l, b-triceps-r)
   and a shared class "m m-<muscle>" so a muscle can be highlighted on its own.
   build(view, prefix) – prefix keeps ids unique when more than one map is on a page. */
(function (root) {
  'use strict';

  // Left-half silhouette parts (mirrored for the right side)
  var SIL = {
    torso: 'M100.5,58 C88,58 72,60 62,68 L60,90 C60,110 68,125 72,140 C74,155 76,168 78,180 C72,190 70,200 70,214 L100.5,214 Z',
    neck: 'M94,40 L94,60 L100.5,62 L100.5,40 Z',
    arm: 'M60,70 C52,70 47,77 46,88 L42,130 C41,140 38,152 36,168 L33,190 C32,198 33,204 37,206 C41,208 45,204 46,198 L52,172 C55,158 58,146 61,132 L66,100 C67,90 66,78 60,70 Z',
    leg: 'M70,206 C67,234 67,266 71,292 C72,302 72,311 74,320 C71,340 71,362 76,386 L76,408 C75,415 73,421 71,426 L90,428 C92,421 92,414 92,406 L93,384 C96,362 96,340 94,320 C96,308 98,298 98,286 L98,210 Z'
  };

  // Left-half muscle paths. Order matters (later = drawn on top).
  var FRONT = [
    ['outer',     'M70,204 C67.5,234 67.5,266 71,292 C73,297 76,298 78,296 C76,268 76,242 77,216 C74,210 72,206 70,204 Z'],
    ['quads',     'M77,216 C75,240 75,268 78,296 C82,300 87,300 90,296 C92,270 91,240 90,216 C86,212 81,212 77,216 Z'],
    ['inner',     'M91,216 L98,212 L98,286 C97,292 95,296 91,297 C92,270 92,244 91,216 Z'],
    ['calves',    'M73,324 C71,342 72,362 76,384 L88,384 C91,364 93,344 92,324 C86,318 78,318 73,324 Z'],
    ['abs',       'M100,120 C92,122 85,121 80,118 C78,130 78,142 79,156 C79,166 80,174 82,182 C90,184 96,184 100,184 Z'],
    ['chest',     'M100,78 C92,73 78,73 68,80 L67,98 C72,112 86,118 100,114 Z'],
    ['shoulders', 'M60,68 C53,69 47,76 46,88 L46,104 C54,108 62,104 67,98 L67,80 C67,74 64,69 60,68 Z'],
    ['biceps',    'M45,106 C53,110 61,106 66,100 L62,131 L42.5,130 C43,120 44,112 45,106 Z']
  ];

  var BACK = [
    ['outer',     'M71,205 C67.5,234 67.5,266 71,292 C73,297 76,299 78,298 C76,276 75,254 77,235 C73,228 72,222 72,212 Z'],
    ['hamstrings','M77,235 C75,258 75,280 78,298 C82,302 88,302 91,298 C92,276 92,254 90,237 C85,241 80,240 77,235 Z'],
    ['inner',     'M91,237 L98,233 L98,288 C97,294 95,298 92,299 C92,276 92,256 91,237 Z'],
    ['calves',    'M73,322 C70,342 71,364 76,386 L89,386 C93,366 96,344 94,322 C88,314 79,314 73,322 Z'],
    ['glutes',    'M100,192 C92,188 82,188 76,196 C72,206 72,222 77,230 C84,236 92,235 98,231 L98,214 L100,214 Z'],
    ['lowerback', 'M100,149 L81,149 C80,160 79,172 79,182 C88,188 96,188 100,188 Z'],
    ['upperback', 'M100,64 C90,64 78,67 69,74 L67,98 C70,114 76,130 81,146 L100,146 Z'],
    ['shoulders', 'M60,68 C53,69 47,76 46,88 L46,104 C54,108 62,104 67,98 L67,80 C67,74 64,69 60,68 Z'],
    ['triceps',   'M45,106 C53,110 61,106 66,100 L62,131 L42.5,130 C43,120 44,112 45,106 Z']
  ];

  // Purely decorative detail lines (not muscles)
  var FRONT_DETAIL = 'M100,120 L100,184 M82,134 C90,136 95,136 100,134 M80,148 C89,150 95,150 100,148 M80,162 C89,164 95,164 100,162 M100,134 C105,136 110,136 118,134 M100,148 C105,150 111,150 120,148 M100,162 C105,164 111,164 120,162';
  var BACK_DETAIL = 'M100,62 L100,190';

  var MUSCLES = {
    biceps: 'Biceps',
    triceps: 'Triceps',
    shoulders: 'Shoulders',
    chest: 'Chest',
    upperback: 'Upper Back',
    lowerback: 'Lower Back',
    abs: 'Abs',
    glutes: 'Glutes',
    quads: 'Quads',
    hamstrings: 'Hamstrings',
    inner: 'Inner Thighs',
    outer: 'Outer Thighs',
    calves: 'Calves'
  };

  function mirror(s) {
    return '<g transform="translate(200 0) scale(-1 1)">' + s + '</g>';
  }

  function silhouette() {
    var half = '<path d="' + SIL.torso + '"/><path d="' + SIL.neck + '"/><path d="' + SIL.arm + '"/><path d="' + SIL.leg + '"/>';
    var all = half + mirror(half) + '<circle cx="100" cy="28" r="15"/>';
    // layer A draws the outline, layer B covers inner strokes so only the outer contour remains
    return '<g class="sil">' + all + '</g><g class="sil-fill">' + all + '</g>';
  }

  function muscle(view, key, d, pre) {
    var base = (pre || '') + view + '-' + key;
    var attrs = ' class="m m-' + key + '" data-muscle="' + key + '"';
    return '<path id="' + base + '-l"' + attrs + ' d="' + d + '"/>' +
           mirror('<path id="' + base + '-r"' + attrs + ' d="' + d + '"/>');
  }

  function build(view, pre) {
    var list = view === 'f' ? FRONT : BACK;
    var label = view === 'f' ? 'Front view' : 'Back view';
    var detail = view === 'f' ? FRONT_DETAIL : BACK_DETAIL;
    var out = '<svg viewBox="0 0 200 440" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + label + ' muscle map">';
    out += silhouette();
    for (var i = 0; i < list.length; i++) out += muscle(view, list[i][0], list[i][1], pre);
    out += '<path class="detail" d="' + detail + '"/>';
    out += '</svg>';
    return out;
  }

  var api = { build: build, MUSCLES: MUSCLES, KEYS: Object.keys(MUSCLES) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SOMA_BODY = api;
})(typeof window !== 'undefined' ? window : globalThis);
