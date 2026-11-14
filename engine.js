/* Shared rules for the browser and the rule verification script. */
(function (root) {
  const order = ['R','N','B','Q','K','K','Q','B','N','R'];
  const promotionTypes=['K','Q','R','B','N'];
  const opposite=color=>color==='white'?'black':'white';
  function castlePair(game,color,file){
    const row=color==='white'?9:0,rookFile=file===4?0:9;
    const king=game.board[row][file],rook=game.board[row][rookFile];
    return king?.type==='K'&&king.color===color&&king.castleFile===file&&!king.moved&&
      rook?.type==='R'&&rook.color===color&&rook.castleFile===rookFile&&!rook.moved;
  }
  // Geometric attacks include pawns and pinned pieces, independently of turns
  // and of how many kings either player has. Castling must use these attacks.
  function squareAttacked(game,r,c,by){
    for(let a=0;a<10;a++)for(let b=0;b<10;b++){
      const p=game.board[a][b];if(p?.color!==by)continue;
      const dr=r-a,dc=c-b;
      if(p.type==='P'){if(dr===(by==='white'?-1:1)&&Math.abs(dc)===1)return true;continue;}
      if(p.type==='N'){if(Math.abs(dr)*Math.abs(dc)===2)return true;continue;}
      if(p.type==='K'){if(Math.max(Math.abs(dr),Math.abs(dc))===1)return true;continue;}
      if(!(dr||dc))continue;
      const diagonal=Math.abs(dr)===Math.abs(dc),straight=dr===0||dc===0;
      if(!(p.type==='Q'&&(diagonal||straight)||p.type==='B'&&diagonal||p.type==='R'&&straight))continue;
      const sr=Math.sign(dr),sc=Math.sign(dc);let x=a+sr,y=b+sc;
      while((x!==r||y!==c)&&!game.board[x][y]){x+=sr;y+=sc;}
      if(x===r&&y===c)return true;
    }
    return false;
  }
  function enPassantMoves(game,r,c){
    const p=game.board[r]?.[c],ep=game.enPassant;
    if(p?.type!=='P'||!ep||ep.color===p.color||Math.abs(ep.c-c)!==1)return [];
    const victim=game.board[ep.r]?.[ep.c],a=r+(p.color==='white'?-1:1);
    if(victim?.type!=='P'||victim.color!==ep.color||game.board[a]?.[ep.c]!==null)return [];
    return ep.passed.includes(a)?[[a,ep.c]]:[];
  }
  function castlingMoves(game,r,c){
    const p=game.board[r][c];
    if(p?.type!=='K'||r!==(p.color==='white'?9:0)||![4,5].includes(c)||!castlePair(game,p.color,c))return [];
    const rookFile=c===4?0:9,dir=Math.sign(rookFile-c),enemy=opposite(p.color);
    for(let b=c+dir;b!==rookFile;b+=dir)if(game.board[r][b])return [];
    if(squareAttacked(game,r,c,enemy))return [];
    for(const distance of [1,2]){
      const board=game.board.map(row=>row.slice());board[r][c]=null;board[r][c+dir*distance]=p;
      if(distance===2){board[r][rookFile]=null;board[r][c+dir]=game.board[r][rookFile];}
      if(squareAttacked({...game,board},r,c+dir*distance,enemy))return [];
    }
    return [[r,c+dir*2]];
  }
  function positionKey(game) {
    const ep=[];
    for(let r=0;r<10;r++)for(let c=0;c<10;c++)if(game.board[r][c]?.color===game.turn){
      for(const [a,b] of enPassantMoves(game,r,c)){
        const board=game.board.map(row=>row.slice());board[a][b]=board[r][c];board[r][c]=null;board[game.enPassant.r][b]=null;
        const kings=[];board.forEach((row,x)=>row.forEach((p,y)=>{if(p?.type==='K'&&p.color===game.turn)kings.push([x,y]);}));
        if(kings.length!==1||!squareAttacked({...game,board},...kings[0],opposite(game.turn)))ep.push([r,c,a,b]);
      }
    }
    return JSON.stringify([game.turn,game.board.map((row,r)=>row.map(p=>p?{
      type:p.type,color:p.color,...(p.type==='P'&&r===(p.color==='white'?8:1)?{first:!p.moved}:{})
    }:null)),['white','black'].map(color=>[4,5].map(file=>castlePair(game,color,file))),ep]);
  }
  const createGame = (minutes=15) => {
    const game = {
    board: Array.from({length:10}, (_,r) => Array.from({length:10}, (_,c) =>
      r===0 || r===9 ? {type:order[c],color:r===0?'black':'white',...([0,4,5,9].includes(c)?{castleFile:c}:{})} :
      r===1 || r===8 ? {type:'P',color:r===1?'black':'white'} : null)),
    turn:'white', captured:{white:[],black:[]}, winner:null, draw:null, pending:null, enPassant:null, history:[], quietPlies:0, repetitions:new Map(),
    clock:{remaining:{white:minutes*60000,black:minutes*60000},started:false,last:null}, winReason:null
    };
    game.repetitions.set(positionKey(game),1);
    return game;
  };
  function startClock(game,now=Date.now()) {
    if(game.clock.started||game.winner||game.draw) return false;
    game.clock.started=true;game.clock.last=now;return true;
  }
  function tickClock(game,now=Date.now()) {
    if(!game.clock.started||game.winner||game.draw) return false;
    const elapsed=Math.max(0,now-game.clock.last);
    game.clock.last=Math.max(now,game.clock.last);
    game.clock.remaining[game.turn]=Math.max(0,game.clock.remaining[game.turn]-elapsed);
    if(game.clock.remaining[game.turn]===0){
      game.winner=game.turn==='white'?'black':'white';game.winReason='timeout';game.pending=null;return true;
    }
    return false;
  }
  function pseudoMoves(game,r,c) {
    const p=game.board[r]?.[c];
    if (!p || game.winner || game.draw || game.pending || p.color!==game.turn) return [];
    const result=[], inside=(a,b)=>a>=0&&a<10&&b>=0&&b<10;
    function add(a,b) {
      if (!inside(a,b)) return false;
      const target=game.board[a][b];
      if (target?.color===p.color) return false;
      result.push([a,b]); return !target;
    }
    if(p.type==='P') {
      const direction=p.color==='white'?-1:1;
      const a=r+direction,max=!p.moved&&r===(p.color==='white'?8:1)?3:1;
      for(let distance=1;distance<=max;distance++){
        const row=r+direction*distance;if(!inside(row,c)||game.board[row][c])break;
        result.push([row,c]);
      }
      for(const b of [c-1,c+1]) if(inside(a,b)&&game.board[a][b]&&game.board[a][b].color!==p.color) result.push([a,b]);
      result.push(...enPassantMoves(game,r,c));
    } else if(p.type==='N') {
      for(const [a,b] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) add(r+a,c+b);
    } else {
      const straight=[[1,0],[-1,0],[0,1],[0,-1]], diagonal=[[1,1],[1,-1],[-1,1],[-1,-1]];
      const dirs=p.type==='R'?straight:p.type==='B'?diagonal:[...straight,...diagonal];
      for(const [a,b] of dirs) for(let step=1;step<=(p.type==='K'?1:9);step++) if(!add(r+a*step,c+b*step)) break;
      if(p.type==='K')result.push(...castlingMoves(game,r,c));
    }
    return result;
  }
  function safeAfterMove(state,color){
    if(state.winner)return state.winner===color;
    if(state.draw)return true;
    return winningThreats(state)[color==='white'?'black':'white'].length===0;
  }
  function promotionChoices(game){
    if(!game.pending)return [];
    return game.pending.choices.filter(type=>{
      const next=copyGame(game),color=game.pending.color;
      promote(next,type,false);
      return safeAfterMove(next,color);
    });
  }
  function moves(game,r,c){
    return pseudoMoves(game,r,c).filter(([a,b])=>{
      const next=copyGame(game),color=game.turn;
      move(next,r,c,a,b,false);
      return next.pending?promotionChoices(next).length>0:safeAfterMove(next,color);
    });
  }
  function finish(game,adjudicate=true) {
    game.turn=game.turn==='white'?'black':'white';
    const key=positionKey(game), count=(game.repetitions.get(key)||0)+1;
    game.repetitions.set(key,count);
    if(adjudicate&&isCheckmate(game)){
      game.winner=game.turn==='white'?'black':'white';game.winReason='checkmate';
    }
    else if(adjudicate&&isStalemate(game)){
      game.draw='stalemate';
    }
    else if(count>=3) game.draw='repetition';
    else if(game.quietPlies>=60) game.draw='thirtyMoves';
  }
  function move(game,r,c,a,b,adjudicate=true) {
    const targetKing=game.board[a]?.[b];
    if(targetKing?.type==='K'&&game.board.flat().filter(p=>p?.type==='K'&&p.color===targetKing.color).length===1)return false;
    if(!(adjudicate?moves:pseudoMoves)(game,r,c).some(([x,y])=>x===a&&y===b)) return false;
    const p=game.board[r][c],epCapture=p.type==='P'&&c!==b&&!game.board[a][b];
    const captureSquare=epCapture?[game.enPassant.r,b]:[a,b],target=game.board[captureSquare[0]][captureSquare[1]];
    game.quietPlies=p.type==='P'||target?0:game.quietPlies+1;
    if(target) game.captured[target.color].push({...target});
    if(epCapture)game.board[captureSquare[0]][captureSquare[1]]=null;
    game.board[a][b]={...p,moved:true}; game.board[r][c]=null;
    const castle=p.type==='K'&&Math.abs(b-c)===2;
    if(castle){const rookFile=c===4?0:9,rookTo=c+Math.sign(b-c);game.board[r][rookTo]={...game.board[r][rookFile],moved:true};game.board[r][rookFile]=null;}
    game.enPassant=p.type==='P'&&Math.abs(a-r)>1?{r:a,c:b,color:p.color,passed:Array.from({length:Math.abs(a-r)-1},(_,i)=>r+Math.sign(a-r)*(i+1))}:null;

    game.history.push({color:p.color,type:p.type,from:[r,c],to:[a,b],capture:target?.type||null});
    if(epCapture)game.history.at(-1).enPassant=captureSquare;
    if(castle)game.history.at(-1).castle={from:[r,c===4?0:9],to:[r,c+Math.sign(b-c)]};
    if(target?.type==='K'&&!game.board.some(row=>row.some(q=>q?.color===target.color&&q.type==='K'))){game.winner=p.color;game.winReason='kingCapture';}
    if(!game.winner&&p.type==='P'&&(a===0||a===9)) {
      game.pending={r:a,c:b,color:p.color,choices:[...promotionTypes]};
    }
    if(adjudicate&&game.pending)game.pending.choices=promotionChoices(game);
    if(!game.pending&&!game.winner) finish(game,adjudicate);
    return true;
  }
  function promote(game,type,adjudicate=true) {
    const p=game.pending;
    if(game.winner||game.draw||!p||!p.choices.includes(type)) return false;
    if(adjudicate&&!promotionChoices(game).includes(type))return false;
    game.board[p.r][p.c]={type,color:p.color,moved:true};
    game.history[game.history.length-1].promotion=type;
    game.pending=null; finish(game,adjudicate); return true;
  }
  function winningThreats(game) {
    const threats={white:[],black:[]};
    if(game.winner||game.draw||game.pending) return threats;
    const kings={white:0,black:0};
    for(const row of game.board)for(const p of row)if(p?.type==='K')kings[p.color]++;
    for(const color of ['white','black']){
      const opponent=color==='white'?'black':'white';
      const view={...game,turn:color};
      game.board.forEach((row,r)=>row.forEach((p,c)=>{
        if(p?.color!==color) return;
        for(const [a,b] of pseudoMoves(view,r,c)){
          const target=game.board[a][b];
          if(kings[opponent]===1&&target?.color===opponent&&target.type==='K')
            threats[color].push({reason:'lastKing',from:[r,c],to:[a,b]});
        }
      }));
    }
    return threats;
  }
  function unsafeKingMoves(game) {
    const result={white:[],black:[]};
    if(game.winner||game.draw||game.pending) return result;
    for(const color of [game.turn]){
      const kings=[];
      game.board.forEach((row,r)=>row.forEach((p,c)=>{if(p?.color===color&&p.type==='K')kings.push([r,c]);}));
      if(kings.length!==1)continue;
      const [r,c]=kings[0],opponent=color==='white'?'black':'white';
      for(const [a,b] of pseudoMoves({...game,turn:color},r,c)){
        // Simulate the actual move so captured attackers, changed cannon screens,
        // newly opened lines, and immediate game endings are all reflected.
        const next={...game,turn:color,
          board:game.board.map(row=>row.map(p=>p?{...p}:null)),
          captured:{white:[...game.captured.white],black:[...game.captured.black]},
          history:[...game.history],repetitions:new Map(game.repetitions)};
        if(!move(next,r,c,a,b,false))continue;
        if(winningThreats(next)[opponent].some(t=>t.reason==='lastKing'))result[color].push([a,b]);
      }
    }
    return result;
  }
  function copyGame(game){
    return {...game,board:game.board.map(row=>row.map(p=>p?{...p}:null)),
      enPassant:game.enPassant?{...game.enPassant,passed:[...game.enPassant.passed]}:null,
      pending:game.pending?{...game.pending,choices:[...game.pending.choices]}:null,
      captured:{white:[...game.captured.white],black:[...game.captured.black]},
      history:game.history.map(entry=>({...entry})),repetitions:new Map(game.repetitions)};
  }
  function isCheckmate(game){
    if(game.winner||game.draw||game.pending)return false;
    const opponent=game.turn==='white'?'black':'white';
    return winningThreats(game)[opponent].some(t=>t.reason==='lastKing')&&!hasLegalMoves(game);
  }
  function hasLegalMoves(game){
    for(let r=0;r<10;r++)for(let c=0;c<10;c++)if(moves(game,r,c).length)return true;
    return false;
  }
  function isStalemate(game){
    if(game.winner||game.draw||game.pending)return false;
    const opponent=game.turn==='white'?'black':'white';
    return !winningThreats(game)[opponent].some(t=>t.reason==='lastKing')&&!hasLegalMoves(game);
  }
  const api={createGame,moves,move,promote,positionKey,startClock,tickClock,winningThreats,unsafeKingMoves,isCheckmate,isStalemate,pseudoMoves,copyGame,enPassantMoves,squareAttacked};
  if(typeof module!=='undefined') module.exports=api; else root.Chess10=api;
})(globalThis);
