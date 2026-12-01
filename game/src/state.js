// state.js — shared game state, constants, crafting, inventory
var WORLD_W = 1600, WORLD_H = 1000, DAY_LEN = 75, NIGHT_LEN = 45, TOTAL_NIGHTS = 5, PLAYER_SPEED = 150, WOLF_SPEED = 105, GATHER_TIME = 0.9, VIEW_W = 1280, VIEW_H = 720;

var RECIPES = {
  campfire: {name:'Campfire', cost:{wood:5, stone:3}, desc:'Light + warmth. Wolves keep their distance. Cook meat here.'},
  shelter: {name:'Shelter', cost:{wood:8, fiber:4}, desc:'Sleep safe. Hunger drains 50% slower at night.'},
  spearWood: {name:'Wooden Spear', cost:{wood:3}, desc:'+1 attack. Wolves die in 3 hits.'},
  spearStone: {name:'Stone Spear', cost:{wood:3, stone:2}, desc:'+2 attack. Wolves die in 2 hits. Needs a Wooden Spear first.'},
  pyre: {name:'Signal Pyre', cost:{wood:12, stone:6, fiber:6}, desc:'Build at the stone circle, then survive Night 5. Rescue comes at dawn.'}
};

var G = null;

function newGame(seed){
  seed = seed == null ? 'ashfall-1' : String(seed);
  var g = {
    seed: seed,
    rng: mulberry32(hashSeed(seed)),
    started: false,
    over: false,
    won: false,
    paused: false,
    day: 1,
    phase: 'day',
    phaseT: DAY_LEN,
    elapsed: 0,
    hp: 100,
    hunger: 100,
    warmth: 100,
    inv: {wood:0, stone:0, fiber:0, berry:0, meat:0, cooked:0},
    spear: 0,
    fire: false, firePos: null,
    shelter: false, shelterPos: null,
    pyre: false, pyreLit: false,
    player: {x:800, y:500, dir:0, moving:false, swing:0, hurt:0},
    wolves: [],
    nodes: [],
    hut: {x:1120, y:300},
    circle: {x:800, y:180},
    traderMet: false,
    notesFound: 0,
    notesTotal: 3,
    kills: 0,
    gathered: 0,
    crafted: 0,
    log: [],
    objectives: [
      {id:'gather-wood', text:'Gather 10 wood', done:false},
      {id:'meet-mara', text:'Meet Mara the hermit at her hut', done:false},
      {id:'campfire', text:'Build a campfire', done:false},
      {id:'shelter', text:'Build a shelter', done:false},
      {id:'spear', text:'Craft a spear', done:false},
      {id:'pyre', text:'Build the Signal Pyre at the stone circle', done:false},
      {id:'survive', text:'Survive Night 5 and light the pyre', done:false}
    ],
    storm: false,
    stormT: 0,
    msg: '',
    msgT: 0,
    swingCd: 0,
    gatherP: 0,
    gatherTarget: null,
    moveTarget: null,
    starveWarned: false
  };
  G = g;
  return g;
}

function hasCost(cost){
  if(!G || !cost) return false;
  for(var k in cost){ if((G.inv[k]||0) < cost[k]) return false; }
  return true;
}

function payCost(cost){
  if(!G || !cost) return false;
  for(var k in cost){ G.inv[k] = (G.inv[k]||0) - cost[k]; }
  return true;
}

function addItem(kind, n){
  if(!G) return;
  n = n || 1;
  G.inv[kind] = clamp((G.inv[kind]||0) + n, 0, 99);
  if(kind === 'wood' || kind === 'stone' || kind === 'fiber' || kind === 'berry') G.gathered += n;
  if(G.inv.wood >= 10 && G.objectives){ setObjective('gather-wood', true); }
}

function setObjective(id, done){
  if(!G || !G.objectives) return;
  for(var i=0; i<G.objectives.length; i++){
    var o = G.objectives[i];
    if(o.id === id){
      if(done && !o.done){ o.done = true; addLog('✓ Objective complete: ' + o.text); }
      else o.done = !!done;
      return;
    }
  }
}

function objectivesDone(){
  if(!G || !G.objectives) return 0;
  var c = 0;
  for(var i=0; i<G.objectives.length; i++){ if(G.objectives[i].done) c++; }
  return c;
}

function craft(kind){
  if(!G) return false;
  var r = RECIPES[kind];
  if(!r) return false;

  // pyre must be built at the stone circle
  if(kind === 'pyre'){
    if(G.pyre){ addLog('The Signal Pyre is already built.'); return false; }
    var pd = dist(G.player.x, G.player.y, G.circle.x, G.circle.y);
    if(pd > 140){
      addLog('The pyre must be built at the stone circle, north of camp.');
      return false;
    }
  }

  // stone spear requires wooden spear first
  if(kind === 'spearStone' && G.spear < 1){
    addLog('Craft a Wooden Spear first.');
    return false;
  }

  // already owned checks
  if(kind === 'campfire' && G.fire){ addLog('You already have a campfire.'); return false; }
  if(kind === 'shelter' && G.shelter){ addLog('You already have a shelter.'); return false; }
  if(kind === 'spearWood' && G.spear >= 1){ addLog('You already have a spear.'); return false; }
  if(kind === 'spearStone' && G.spear >= 2){ addLog('You already have a stone spear.'); return false; }

  if(!hasCost(r.cost)){
    addLog('Not enough resources.');
    return false;
  }

  payCost(r.cost);
  G.crafted++;

  if(kind === 'campfire'){
    G.fire = true;
    G.firePos = {x:G.player.x, y:G.player.y};
    setObjective('campfire', true);
  } else if(kind === 'shelter'){
    G.shelter = true;
    G.shelterPos = {x:G.player.x, y:G.player.y};
    setObjective('shelter', true);
  } else if(kind === 'spearWood'){
    G.spear = 1;
    setObjective('spear', true);
  } else if(kind === 'spearStone'){
    G.spear = 2;
    setObjective('spear', true);
  } else if(kind === 'pyre'){
    G.pyre = true;
    setObjective('pyre', true);
  }

  if(typeof sfx === 'function') sfx('craft');
  addLog('Built: ' + r.name);
  return true;
}

function eat(kind){
  if(!G) return false;
  if(kind === 'berry'){
    if(G.inv.berry <= 0){ addLog('You have no berries.'); return false; }
    G.inv.berry--;
    G.hunger = clamp(G.hunger + 18, 0, 100);
    addLog('Ate a berry. (+18 hunger)');
    return true;
  }
  if(kind === 'cooked'){
    if(G.inv.cooked <= 0){ addLog('You have no cooked meat.'); return false; }
    G.inv.cooked--;
    G.hunger = clamp(G.hunger + 35, 0, 100);
    G.hp = clamp(G.hp + 8, 0, 100);
    addLog('Ate cooked meat. (+35 hunger, +8 hp)');
    return true;
  }
  if(kind === 'meat'){
    if(G.inv.meat <= 0){ addLog('You have no raw meat.'); return false; }
    G.inv.meat--;
    G.hunger = clamp(G.hunger + 8, 0, 100);
    G.hp = clamp(G.hp - 4, 0, 100);
    addLog('Raw meat made you sick. Cook it at a campfire.');
    return true;
  }
  return false;
}

function cookMeat(){
  if(!G) return false;
  if(!G.fire){ addLog('You need a campfire to cook.'); return false; }
  if(!G.firePos){ addLog('You need a campfire to cook.'); return false; }
  var d = dist(G.player.x, G.player.y, G.firePos.x, G.firePos.y);
  if(d > 160){ addLog('Move closer to the campfire to cook.'); return false; }
  if(G.inv.meat <= 0){ addLog('You have no raw meat to cook.'); return false; }
  var n = Math.min(3, G.inv.meat);
  G.inv.meat -= n;
  G.inv.cooked = clamp((G.inv.cooked||0) + n, 0, 99);
  addLog('Cooked ' + n + ' meat.');
  return true;
}

function hurtPlayer(dmg, cause){
  if(!G || G.over) return;
  dmg = dmg || 0;
  G.hp = clamp(G.hp - dmg, 0, 100);
  G.player.hurt = 0.5;
  if(typeof sfx === 'function') sfx('hurt');
  if(cause) addLog(cause);
  if(G.hp <= 0){
    if(typeof endGame === 'function') endGame(false, cause || 'You died.');
  }
}

function addLog(msg){
  if(!G) return;
  G.log.push(String(msg));
  while(G.log.length > 6) G.log.shift();
  if(typeof updateHUD === 'function') updateHUD();
}

function dayPhaseName(){
  if(!G) return '';
  if(G.phase === 'night') return 'Night ' + G.day;
  var frac = DAY_LEN > 0 ? clamp(G.phaseT / DAY_LEN, 0, 1) : 1;
  var sub;
  if(frac > 0.666) sub = 'Morning';
  else if(frac > 0.333) sub = 'Afternoon';
  else sub = 'Evening';
  return 'Day ' + G.day + ' — ' + sub;
}

function isNight(){
  return !!(G && G.phase === 'night');
}
