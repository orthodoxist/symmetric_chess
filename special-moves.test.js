const assert=require('node:assert/strict');
const E=require('./engine.js'),AI=require('./ai.js'),{pack,unpack,Session}=require('./online.js');
const M=require('./material.js');
const {EventEmitter}=require('node:events');
const enemy=color=>color==='white'?'black':'white';
const has=(g,r,c,a,b)=>E.moves(g,r,c).some(p=>p[0]===a&&p[1]===b);
function empty(color='white'){
  const g=E.createGame();g.board=Array.from({length:10},()=>Array(10).fill(null));g.turn=color;
  for(const [side,row] of [['white',9],['black',0]])for(const c of [8,9])g.board[row][c]={type:'K',color:side};
  return g;
}
function castleGame(color){
  const g=empty(color),row=color==='white'?9:0;
  g.board[row].fill(null);
  for(const c of [0,4,5,9])g.board[row][c]={type:c===0||c===9?'R':'K',color,castleFile:c};
  return g;
}
for(const color of ['white','black']){
  const start=color==='white'?8:1,dir=color==='white'?-1:1;
  for(const distance of [1,2,3]){
    let g=empty(color);g.board[start][4]={type:'P',color};
    assert(E.move(g,start,4,start+dir*distance,4));assert.equal(g.board[start+dir*distance][4].moved,true);
    g.turn=color;assert(!has(g,start+dir*distance,4,start+dir*(distance+2),4));
    assert.equal(Boolean(g.enPassant),distance>1);
  }
  for(const blocker of [1,2,3]){
    const g=empty(color);g.board[start][4]={type:'P',color};g.board[start+dir*blocker][4]={type:'N',color:enemy(color)};
    assert.equal(E.moves(g,start,4).filter(p=>p[1]===4).length,blocker-1);
  }
  for(const distance of [2,3])for(let crossed=1;crossed<distance;crossed++)for(const file of [3,5]){
    const g=empty(color),end=start+dir*distance,target=start+dir*crossed,capturer=target+dir;
    g.board[start][4]={type:'P',color};g.board[capturer][file]={type:'P',color:enemy(color),moved:true};
    assert(E.move(g,start,4,end,4));assert(has(g,capturer,file,target,4));
    assert(M.captureThreats(g).some(t=>t.from.join()===`${capturer},${file}`&&t.to.join()===`${target},4`));
    const key=E.positionKey(g),noEp=E.copyGame(g);noEp.enPassant=null;assert.notEqual(key,E.positionKey(noEp));
    const snapshot=JSON.stringify(pack(g));E.moves(g,capturer,file);const child=AI.applyAction(g,{from:[capturer,file],to:[target,4]});assert(child);assert.equal(child.board[end][4],null);assert.equal(JSON.stringify(pack(g)),snapshot);
    const remote=unpack(JSON.parse(JSON.stringify(pack(g))));assert(has(remote,capturer,file,target,4));
    assert(E.move(g,capturer,file,target,4));assert.equal(g.board[end][4],null);assert.equal(g.board[target][4].color,enemy(color));
    assert.equal(g.captured[color].at(-1).type,'P');assert.equal(g.quietPlies,0);assert.deepEqual(g.history.at(-1).enPassant,[end,4]);assert.equal(g.enPassant,null);
  }
  let g=empty(color);g.board[start][4]={type:'P',color};g.board[start+dir*3][3]={type:'P',color:enemy(color),moved:true};
  assert(E.move(g,start,4,start+dir*3,4));
  const row=enemy(color)==='white'?9:0;
  assert(E.move(g,row,8,row+(row===9?-1:1),8));assert.equal(g.enPassant,null);
  g.turn=enemy(color);assert(!has(g,start+dir*3,3,start+dir*2,4));
  // Each original king has an independent castling right.
  g=castleGame(color);const home=color==='white'?9:0;
  assert(has(g,home,4,home,2));assert(has(g,home,5,home,7));
  const aiCastle=AI.applyAction(g,{from:[home,4],to:[home,2]});assert(aiCastle);assert.equal(aiCastle.board[home][3].type,'R');
  const before=JSON.stringify(pack(g));E.moves(g,home,4);assert.equal(JSON.stringify(pack(g)),before);
  let remote=unpack(JSON.parse(JSON.stringify(pack(g))));assert(has(remote,home,4,home,2));
  assert(E.move(g,home,4,home,2));assert.equal(g.board[home][3].type,'R');assert.equal(g.board[home][0],null);
  assert.deepEqual(g.history.at(-1).castle,{from:[home,0],to:[home,3]});g.turn=color;
  assert(E.move(g,home,5,home,7));assert.equal(g.board[home][6].type,'R');assert.equal(g.board[home][9],null);
  for(const [king,to,rook,between] of [[4,2,0,[1,2,3]],[5,7,9,[6,7,8]]]){
    for(const file of [king,...between.slice(king===4?1:0,king===4?3:2)]){
      g=castleGame(color);g.board[home+(home===9?-4:4)][file]={type:'R',color:enemy(color)};
      assert(!has(g,home,king,home,to),`attacked ${color} ${file}`);
    }
    for(const file of between){g=castleGame(color);g.board[home][file]={type:'N',color};assert(!has(g,home,king,home,to));}
    for(const file of [king,rook]){g=castleGame(color);g.board[home][file].moved=true;assert(!has(g,home,king,home,to));}
    g=castleGame(color);g.board[home][rook]={type:'R',color,moved:true};assert(!has(g,home,king,home,to));
    // The rook may be attacked; the king may not cross a pawn attack.
    g=castleGame(color);g.board[home+(home===9?-4:4)][rook]={type:'R',color:enemy(color)};assert(has(g,home,king,home,to));
    g=castleGame(color);g.board[home+(home===9?-1:1)][king===4?2:7]={type:'P',color:enemy(color)};assert(!has(g,home,king,home,to));
    for(const type of ['N','B','Q','K']){
      g=castleGame(color);const offset=home===9?-1:1,crossing=king+Math.sign(to-king);
      const attackRow=home+offset*(type==='K'?1:2),attackFile=type==='N'?crossing-1:type==='K'?crossing:crossing-2;
      g.board[attackRow][attackFile]={type,color:enemy(color)};assert(!has(g,home,king,home,to),`${type} attacks castling path`);
    }
  }
  g=castleGame(color);const rights=E.positionKey(g);g.board[home][0].moved=true;assert.notEqual(E.positionKey(g),rights);
  // Moving out and returning never restores rights.
  g=castleGame(color);assert(E.move(g,home,0,home+(home===9?-1:1),0));g.turn=color;
  assert(E.move(g,home+(home===9?-1:1),0,home,0));g.turn=color;assert(!has(g,home,4,home,2));assert(has(g,home,5,home,7));
  for(const type of ['K','Q','R','B','N'])for(const capture of [false,true]){
    g=empty(color);const from=color==='white'?1:8,to=color==='white'?0:9;
    g.board[from][3]={type:'P',color,moved:true};if(capture)g.board[to][4]={type:'N',color:enemy(color)};
    g.captured[color]=[{type:'B',color}];const inventory=JSON.stringify(g.captured[color]);
    assert(E.move(g,from,3,to,capture?4:3));assert.deepEqual(g.pending.choices,['K','Q','R','B','N']);assert(E.promote(g,type));
    assert.equal(g.board[to][capture?4:3].type,type);assert.equal(g.board[to][capture?4:3].moved,true);assert.equal(JSON.stringify(g.captured[color]),inventory);
  }
}
// En passant cannot open a rook line against the last king.
let g=empty('black');g.board[9][8]=g.board[9][9]=null;g.board[4][0]={type:'K',color:'white'};
g.board[4][9]={type:'R',color:'black'};g.board[4][3]={type:'P',color:'white',moved:true};g.board[1][4]={type:'P',color:'black'};
assert(E.move(g,1,4,4,4));assert(!has(g,4,3,3,4));
const noEp=E.copyGame(g);noEp.enPassant=null;assert.equal(E.positionKey(g),E.positionKey(noEp));
// No capturing right means en passant metadata cannot prevent repetition.
g=empty();g.board[8][4]={type:'P',color:'white'};assert(E.move(g,8,4,5,4));const noCapture=E.copyGame(g);noCapture.enPassant=null;assert.equal(E.positionKey(g),E.positionKey(noCapture));
// Online authority executes the same special moves and sends the complete state.
// Replay reconstructs first-move rights and the temporary en passant window.
g=E.createGame();
for(const coordinates of [[8,3,5,3],[1,0,2,0],[5,3,4,3],[2,0,3,0],[4,3,3,3],[1,4,4,4],[3,3,2,4]])assert(E.move(g,...coordinates));
assert(g.history.at(-1).enPassant);const replay=E.createGame();
for(const entry of g.history)assert(E.move(replay,...entry.from,...entry.to,false));
assert.equal(E.positionKey(replay),E.positionKey(g));assert.deepEqual(replay.board,g.board);assert.deepEqual(replay.captured,g.captured);
// Online authority executes the same special moves and sends the complete state.
class Peer extends EventEmitter{destroy(){}}
const host=new Session({Peer,host:true}),guest=new Session({Peer});
try{
  host.conn={open:true,send:m=>guest.receive(JSON.parse(JSON.stringify(m))),close(){}};host.ready=true;
  host.game=castleGame('white');assert(host.apply({kind:'move',from:[9,4],to:[9,2]},'white',0));assert.equal(guest.game.board[9][3].type,'R');
  host.game=empty('black');host.game.board[1][4]={type:'P',color:'black'};host.game.board[3][3]={type:'P',color:'white',moved:true};
  assert(host.apply({kind:'move',from:[1,4],to:[4,4]},'black',1));assert(host.apply({kind:'move',from:[3,3],to:[2,4]},'white',2));
  assert.equal(guest.game.board[4][4],null);assert.equal(guest.game.board[2][4].color,'white');assert.equal(guest.game.captured.black.at(-1).type,'P');
}finally{host.close();guest.close();}
console.log('Passed: both colors, 1/2/3-square pawn starts, all en passant crossing cases, expiry, pinned capture, independent castling, attacked paths, permanent rights, all promotions, repetition identity, AI simulation and online special moves.');
