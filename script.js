/*   project-chess game
*/

const PIECES = {
    K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
    k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟'
};

const files = ['a','b','c','d','e','f','g','h'];

let state, selectedSquare, legalMovesCache, moveHistory, flipBoard=false;

const boardEl = document.getElementById('board');
const turnText = document.getElementById('turnText');
const movesEl = document.getElementById('moves');
const resultText = document.getElementById('resultText');
const overlay = document.getElementById('overlay');
const promoOptions = document.getElementById('promoOptions');

function init(){
    // initial position
    state = {
        board: [
            ['r','n','b','q','k','b','n','r'],
            ['p','p','p','p','p','p','p','p'],
            ['','','','','','','',''],
            ['','','','','','','',''],
            ['','','','','','','',''],
            ['','','','','','','',''],
            ['P','P','P','P','P','P','P','P'],
            ['R','N','B','Q','K','B','N','R']
        ],
        whiteToMove: true,
        castling: {wks:true,wqs:true,bks:true,bqs:true},
        enPassant: null, // square like 'e6'
        halfmoveClock:0,
        fullmove:1
    };
    selectedSquare = null;
    legalMovesCache = {};
    moveHistory = [];
    render();
    updateTurn();
    resultText.textContent = '';
    movesEl.innerHTML = '';
}

function cloneState(s){
    return {
        board: s.board.map(r => r.slice()),
        whiteToMove: s.whiteToMove,
        castling: Object.assign({}, s.castling),
        enPassant: s.enPassant,
        halfmoveClock: s.halfmoveClock,
        fullmove: s.fullmove
    };
}

function render(){
    boardEl.innerHTML = '';
    const size = 8;
    for(let r=0;r<size;r++){
        for(let c=0;c<size;c++){
            const sq = document.createElement('div');
            sq.className = 'square';
            const isLight = (r + c) % 2 === 0;
            sq.classList.add(isLight ? 'light' : 'dark');
            const rank = 8 - r;
            const file = files[c];
            const coord = file + rank;
            sq.dataset.coord = coord;
            // rank/file labels
            if(c===0){
                const lbl = document.createElement('div');
                lbl.className='rank-file rank';
                lbl.textContent = rank;
                sq.appendChild(lbl);
            }
            if(r===7){
                const lbl = document.createElement('div');
                lbl.className='rank-file file';
                lbl.textContent = file;
                sq.appendChild(lbl);
            }
            // piece
            const piece = getSquare(state.board,r,c);
            if(piece){
                const p = document.createElement('div');
                p.className='piece';
                p.textContent = PIECES[piece];
                sq.appendChild(p);
                if(isLower(piece)) p.style.fontSize = '42px';
            }
            sq.addEventListener('click', onSquareClick);
            boardEl.appendChild(sq);
        }
    }
    applyHighlights();
    if(flipBoard){
        boardEl.style.transform = 'rotate(180deg)';
        Array.from(boardEl.querySelectorAll('.square')).forEach(s=>s.style.transform='rotate(180deg)');
    } else {
        boardEl.style.transform = '';
    }
}

function applyHighlights(){
    const squares = boardEl.querySelectorAll('.square');
    squares.forEach(s=>s.classList.remove('selected','move-highlight','capture-highlight'));
    if(selectedSquare){
        const el = getSquareEl(selectedSquare);
        if(el) el.classList.add('selected');
        const moves = legalMoves(selectedSquare);
        moves.forEach(m=>{
            const targetEl = getSquareEl(m.to);
            if(targetEl){
                if(m.capture) targetEl.classList.add('capture-highlight');
                else targetEl.classList.add('move-highlight');
            }
        });
    }
}

function getSquareEl(coord){
    return boardEl.querySelector(`.square[data-coord="${coord}"]`);
}

function onSquareClick(e){
    const coord = e.currentTarget.dataset.coord;
    const piece = getPieceAtCoord(coord);
    const currentColorIsWhite = state.whiteToMove;
    if(selectedSquare){
        // if click on same square -> deselect
        if(coord === selectedSquare){ selectedSquare = null; render(); return; }
        const moves = legalMoves(selectedSquare);
        const move = moves.find(m=>m.to===coord);
        if(move){
            doMove(move);
            return;
        }
        // otherwise if click own piece -> select
        if(piece && isWhitePiece(piece) === currentColorIsWhite){
            selectedSquare = coord;
            render();
            return;
        }
        // else deselect
        selectedSquare = null;
        render();
        return;
    } else {
        if(piece && isWhitePiece(piece) === currentColorIsWhite){
            selectedSquare = coord;
            render();
        }
    }
}

function getPieceAtCoord(coord){
    const {r,c} = coordToRC(coord);
    return getSquare(state.board,r,c);
}
function getSquare(board,r,c){ return board[r][c] || '';}
function setSquare(board,r,c,val){ board[r][c] = val || ''; }

function coordToRC(coord){
    const f = files.indexOf(coord[0]);
    const r = 8 - parseInt(coord[1],10);
    return {r,c:f};
}
function rcToCoord(r,c){ return files[c] + (8-r); }

function isWhitePiece(p){ return p && p === p.toUpperCase(); }
function isBlackPiece(p){ return p && p === p.toLowerCase(); }
function isLower(p){ return p && p === p.toLowerCase(); }

function legalMoves(from){
    const key = from + (state.whiteToMove ? 'w':'b');
    if(legalMovesCache[key]) return legalMovesCache[key];
    const piece = getPieceAtCoord(from);
    if(!piece) return [];
    const colorWhite = isWhitePiece(piece);
    if(colorWhite !== state.whiteToMove) return [];
    let moves = pseudoLegalMoves(from);
    // filter moves that leave king in check
    moves = moves.filter(m => {
        const s2 = cloneState(state);
        applyMoveToState(s2, m, false);
        return !isKingInCheck(s2, s2.whiteToMove ? 'w':'b');
    });
    legalMovesCache[key] = moves;
    return moves;
}

function pseudoLegalMoves(from){
    const piece = getPieceAtCoord(from);
    if(!piece) return [];
    const {r,c} = coordToRC(from);
    const white = isWhitePiece(piece);
    const dir = white ? -1 : 1;
    const moves = [];
    const add = (toR,toC,opts={})=>{
        if(toR<0||toR>7||toC<0||toC>7) return;
        const to = rcToCoord(toR,toC);
        const target = getSquare(state.board,toR,toC);
        if(target === ''){
            moves.push(Object.assign({from,to,capture:false,piece:piece},opts));
        } else {
            if(isWhitePiece(target)!==white) moves.push(Object.assign({from,to,capture:true,piece:piece,captured:target},opts));
        }
    };

    const lower = piece.toLowerCase();
    if(lower==='p'){
        // single forward
        if(getSquare(state.board,r+dir,c)===''){
            moves.push({from,to:rcToCoord(r+dir,c),capture:false,piece});
            // double from starting rank
            const startRank = white ? 6 : 1;
            if(r===startRank && getSquare(state.board,r+2*dir,c)===''){
                moves.push({from,to:rcToCoord(r+2*dir,c),capture:false,piece, doublePawn:true});
            }
        }
        // captures
        for(let dc of [-1,1]){
            const tc = c+dc, tr = r+dir;
            if(tc<0||tc>7||tr<0||tr>7) continue;
            const target = getSquare(state.board,tr,tc);
            if(target && isWhitePiece(target)!==white){
                moves.push({from,to:rcToCoord(tr,tc),capture:true,piece,captured:target});
            }
        }
        // en passant
        if(state.enPassant){
            const ep = coordToRC(state.enPassant);
            if(ep.r === r+dir && Math.abs(ep.c - c)===1){
                // capture en passant target is the square behind ep
                moves.push({from,to:rcToCoord(ep.r,ep.c),capture:true,enPassant:true,piece,captured: white ? 'p':'P'});
            }
        }
    } else if(lower==='n'){
        const deltas = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
        for(const [dr,dc] of deltas) add(r+dr,c+dc);
    } else if(lower==='b' || lower==='q' || lower==='r'){
        const dirs = [];
        if(lower==='b' || lower==='q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
        if(lower==='r' || lower==='q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
        for(const [dr,dc] of dirs){
            let tr=r+dr, tc=c+dc;
            while(tr>=0&&tr<8&&tc>=0&&tc<8){
                const t = getSquare(state.board,tr,tc);
                if(t===''){ moves.push({from,to:rcToCoord(tr,tc),capture:false,piece}); }
                else { if(isWhitePiece(t)!==isWhitePiece(piece)) moves.push({from,to:rcToCoord(tr,tc),capture:true,piece,captured:t}); break; }
                tr+=dr;tc+=dc;
            }
        }
    } else if(lower==='k'){
        for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){
            if(dr===0 && dc===0) continue;
            add(r+dr,c+dc);
        }
        // castling
        if(isWhitePiece(piece) && state.whiteToMove){
            // white castling rights
            if(state.castling.wks && r===7 && c===4){
                // kingside squares f1,g1 are empty and not attacked
                if(getSquare(state.board,7,5)==='' && getSquare(state.board,7,6)==='' &&
                     !isSquareAttacked(rcToCoord(7,4),'b') && !isSquareAttacked(rcToCoord(7,5),'b') && !isSquareAttacked(rcToCoord(7,6),'b')){
                    moves.push({from,to:rcToCoord(7,6),castle:'K'});
                }
            }
            if(state.castling.wqs && r===7 && c===4){
                if(getSquare(state.board,7,3)==='' && getSquare(state.board,7,2)==='' && getSquare(state.board,7,1)==='' &&
                     !isSquareAttacked(rcToCoord(7,4),'b') && !isSquareAttacked(rcToCoord(7,3),'b') && !isSquareAttacked(rcToCoord(7,2),'b')){
                    moves.push({from,to:rcToCoord(7,2),castle:'Q'});
                }
            }
        } else if(!isWhitePiece(piece) && !state.whiteToMove){
            if(state.castling.bks && r===0 && c===4){
                if(getSquare(state.board,0,5)==='' && getSquare(state.board,0,6)==='' &&
                     !isSquareAttacked(rcToCoord(0,4),'w') && !isSquareAttacked(rcToCoord(0,5),'w') && !isSquareAttacked(rcToCoord(0,6),'w')){
                    moves.push({from,to:rcToCoord(0,6),castle:'K'});
                }
            }
            if(state.castling.bqs && r===0 && c===4){
                if(getSquare(state.board,0,3)==='' && getSquare(state.board,0,2)==='' && getSquare(state.board,0,1)==='' &&
                     !isSquareAttacked(rcToCoord(0,4),'w') && !isSquareAttacked(rcToCoord(0,3),'w') && !isSquareAttacked(rcToCoord(0,2),'w')){
                    moves.push({from,to:rcToCoord(0,2),castle:'Q'});
                }
            }
        }
    }
    return moves;
}

function isSquareAttacked(coord, byColorChar){
    const {r,c} = coordToRC(coord);
    const colorIsWhite = (byColorChar==='w');
    // iterate all opponent pieces and see if they attack (simulate moves ignoring checks)
    for(let rr=0;rr<8;rr++) for(let cc=0;cc<8;cc++){
        const p = getSquare(state.board,rr,cc);
        if(!p) continue;
        if(isWhitePiece(p)!==colorIsWhite) continue;
        const from = rcToCoord(rr,cc);
        if(p.toLowerCase()==='p'){
            const dir = isWhitePiece(p) ? -1 : 1;
            for(let dc of [-1,1]){
                const tr = rr+dir, tc = cc+dc;
                if(tr===r && tc===c) return true;
            }
        } else if(p.toLowerCase()==='n'){
            const deltas = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
            for(const [dr,dc] of deltas) if(rr+dr===r && cc+dc===c) return true;
        } else if(p.toLowerCase()==='b' || p.toLowerCase()==='q' || p.toLowerCase()==='r'){
            const dirs=[];
            if(p.toLowerCase()==='b' || p.toLowerCase()==='q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
            if(p.toLowerCase()==='r' || p.toLowerCase()==='q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
            for(const [dr,dc] of dirs){
                let tr=rr+dr, tc=cc+dc;
                while(tr>=0&&tr<8&&tc>=0&&tc<8){
                    if(tr===r && tc===c) return true;
                    if(getSquare(state.board,tr,tc) !== '') break;
                    tr+=dr;tc+=dc;
                }
            }
        } else if(p.toLowerCase()==='k'){
            if(Math.abs(rr-r)<=1 && Math.abs(cc-c)<=1) return true;
        }
    }
    return false;
}

function isKingInCheck(s, side){
    // find king
    const kingChar = side==='w' ? 'K' : 'k';
    for(let r=0;r<8;r++) for(let c=0;c<8;c++){
        if(getSquare(s.board,r,c)===kingChar){
            return squareAttackedInState(s, rcToCoord(r,c), side==='w' ? 'b':'w');
        }
    }
    // no king (!) treat as check
    return true;
}

function squareAttackedInState(s, coord, byColorChar){
    // similar to isSquareAttacked but for a given state s
    const {r,c} = coordToRC(coord);
    const colorIsWhite = (byColorChar==='w');
    for(let rr=0;rr<8;rr++) for(let cc=0;cc<8;cc++){
        const p = getSquare(s.board,rr,cc);
        if(!p) continue;
        if(isWhitePiece(p)!==colorIsWhite) continue;
        const lower = p.toLowerCase();
        if(lower==='p'){
            const dir = isWhitePiece(p) ? -1 : 1;
            for(let dc of [-1,1]) if(rr+dir===r && cc+dc===c) return true;
        } else if(lower==='n'){
            const deltas = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
            for(const [dr,dc] of deltas) if(rr+dr===r && cc+dc===c) return true;
        } else if(lower==='b' || lower==='q' || lower==='r'){
            const dirs=[];
            if(lower==='b' || lower==='q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
            if(lower==='r' || lower==='q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
            for(const [dr,dc] of dirs){
                let tr=rr+dr, tc=cc+dc;
                while(tr>=0&&tr<8&&tc>=0&&tc<8){
                    if(tr===r && tc===c) return true;
                    if(getSquare(s.board,tr,tc) !== '') break;
                    tr+=dr;tc+=dc;
                }
            }
        } else if(lower==='k'){
            if(Math.abs(rr-r)<=1 && Math.abs(cc-c)<=1) return true;
        }
    }
    return false;
}

function doMove(move){
    // allow promotion via modal
    if(move.piece.toLowerCase()==='p'){
        const toRC = coordToRC(move.to);
        const promotionRank = isWhitePiece(move.piece) ? 0 : 7;
        if(toRC.r === promotionRank){
            // show promotion overlay
            showPromotionPicker(move);
            return;
        }
    }
    const captured = applyMoveToState(state, move, true);
    moveHistory.push({move, captured, stateClone: cloneState(state)});
    selectedSquare = null;
    legalMovesCache = {};
    render();
    updateAfterMove(move);
}

function applyMoveToState(s, move, real){
    // mutates state s; returns captured piece or null
    const {from,to} = move;
    const {r:fr, c:fc} = coordToRC(from);
    const {r:tr,c:tc} = coordToRC(to);
    const piece = getSquare(s.board,fr,fc);
    let captured = null;

    // handle en passant capture
    if(move.enPassant){
        const capR = fr;
        const capC = tc;
        captured = getSquare(s.board,capR,capC);
        setSquare(s.board,capR,capC,'');
    } else {
        captured = getSquare(s.board,tr,tc);
    }

    // handle castle
    if(move.castle){
        // move king and rook
        if(move.castle === 'K'){
            // king to g, rook h->f
            setSquare(s.board,tr,tc,piece);
            setSquare(s.board,fr,fc,'');
            setSquare(s.board,tr,5, getSquare(s.board,tr,7));
            setSquare(s.board,tr,7,'');
        } else {
            // queen side: king to c, rook a->d
            setSquare(s.board,tr,tc,piece);
            setSquare(s.board,fr,fc,'');
            setSquare(s.board,tr,3, getSquare(s.board,tr,0));
            setSquare(s.board,tr,0,'');
        }
    } else {
        setSquare(s.board,tr,tc,piece);
        setSquare(s.board,fr,fc,'');
    }

    // promotions handled by move.promotion
    if(move.promotion){
        setSquare(s.board,tr,tc, move.promotion);
    }

    // update castling rights
    if(piece==='K'){
        s.castling.wks = s.castling.wqs = false;
    } else if(piece==='k'){
        s.castling.bks = s.castling.bqs = false;
    } else if(piece==='R'){
        if(fr===7 && fc===0) s.castling.wqs=false;
        if(fr===7 && fc===7) s.castling.wks=false;
    } else if(piece==='r'){
        if(fr===0 && fc===0) s.castling.bqs=false;
        if(fr===0 && fc===7) s.castling.bks=false;
    }

    // if rook captured, update castling rights
    if(captured==='R'){
        const {r:cr,c:cc} = coordToRC(move.to);
        if(cr===7 && cc===0) s.castling.wqs=false;
        if(cr===7 && cc===7) s.castling.wks=false;
    } else if(captured==='r'){
        const {r:cr,c:cc} = coordToRC(move.to);
        if(cr===0 && cc===0) s.castling.bqs=false;
        if(cr===0 && cc===7) s.castling.bks=false;
    }

    // set en passant target
    if(move.doublePawn){
        const epR = (fr + tr)/2;
        s.enPassant = rcToCoord(epR, fc);
    } else {
        s.enPassant = null;
    }

    // halfmove clock
    if(piece.toLowerCase()==='p' || captured) s.halfmoveClock = 0; else s.halfmoveClock++;

    if(real){
        s.whiteToMove = !s.whiteToMove;
        if(!s.whiteToMove) s.fullmove++;
    }

    return captured;
}

function showPromotionPicker(move){
    overlay.classList.add('show');
    promoOptions.innerHTML='';
    const choices = ['q','r','b','n'];
    for(const ch of choices){
        const btn = document.createElement('div');
        btn.className='promo-btn';
        const piece = state.whiteToMove ? ch.toUpperCase() : ch;
        btn.textContent = PIECES[piece];
        btn.addEventListener('click', ()=>{
            move.promotion = piece;
            overlay.classList.remove('show');
            const captured = applyMoveToState(state, move, true);
            moveHistory.push({move, captured, stateClone: cloneState(state)});
            selectedSquare = null;
            legalMovesCache = {};
            render();
            updateAfterMove(move);
        });
        promoOptions.appendChild(btn);
    }
}

function updateAfterMove(move){
    // push move text
    const san = moveToSAN(move);
    const entry = document.createElement('div');
    entry.className='move';
    entry.innerHTML = `<div>${state.whiteToMove ? state.fullmove-1 + '. ' + san : san}</div><div class="msg">${move.piece}${move.capture ? ' x':''}</div>`;
    movesEl.appendChild(entry);
    movesEl.scrollTop = movesEl.scrollHeight;
    legalMovesCache = {};
    // check for check/checkmate/stalemate
    const side = state.whiteToMove ? 'w' : 'b';
    const inCheck = isKingInCheck(state, side);
    const hasMoves = anyLegalMoves(state);
    if(inCheck && !hasMoves){
        resultText.textContent = (side==='w'?'White':'Black') + ' is checkmated';
        alert((side==='w'?'White':'Black') + ' is checkmated');
    } else if(!inCheck && !hasMoves){
        resultText.textContent = 'Stalemate';
        alert('Stalemate');
    } else {
        resultText.textContent = inCheck ? (side==='w'?'White':'Black') + ' is in check' : '';
    }
    updateTurn();
}

function anyLegalMoves(s){
    // check if current side has any legal moves
    for(let r=0;r<8;r++) for(let c=0;c<8;c++){
        const p = getSquare(s.board,r,c);
        if(!p) continue;
        if(isWhitePiece(p)!==s.whiteToMove) continue;
        const from = rcToCoord(r,c);
        const savedState = state; // temporarily set state for pseudo move generation functions
        // we need to use global state reading functions; swap temporarily
        const backup = Object.assign({}, state);
        state = s;
        const moves = pseudoLegalMoves(from);
        state = backup;
        for(const m of moves){
            const s2 = cloneState(s);
            applyMoveToState(s2, m, false);
            if(!isKingInCheck(s2, s2.whiteToMove ? 'w':'b')) {
                return true;
            }
        }
    }
    return false;
}

function moveToSAN(m){
    // simple SAN-like text e2e4 etc.
    let txt = m.piece.toLowerCase()==='p' ? '' : m.piece.toUpperCase();
    if(m.castle === 'K') return 'O-O';
    if(m.castle === 'Q') return 'O-O-O';
    txt += m.from + (m.capture ? 'x' : '-') + m.to;
    if(m.promotion) txt += '=' + m.promotion.toUpperCase();
    return txt;
}

function updateTurn(){
    turnText.textContent = state.whiteToMove ? 'White' : 'Black';
    document.querySelector('.dot').style.background = state.whiteToMove ? 'linear-gradient(180deg,#7ad1ff,#2b8cff)' : '#f2b36b';
}

document.getElementById('undoBtn').addEventListener('click', ()=>{
    if(moveHistory.length===0) return;
    // pop last move
    moveHistory.pop();
    const prev = moveHistory.length ? moveHistory[moveHistory.length-1].stateClone : null;
    if(prev) state = cloneState(prev);
    else init(); // reset
    selectedSquare = null; legalMovesCache = {}; render();
    // rebuild moves list
    movesEl.innerHTML = '';
    for(const h of moveHistory){
        const d = document.createElement('div'); d.className='move';
        d.textContent = moveToSAN(h.move);
        movesEl.appendChild(d);
    }
    resultText.textContent='';
    updateTurn();
});
document.getElementById('restartBtn').addEventListener('click', ()=>init());
document.getElementById('flipBtn').addEventListener('click', ()=>{
    flipBoard = !flipBoard; render();
});

overlay.addEventListener('click', (e)=>{ if(e.target===overlay) overlay.classList.remove('show'); });

init();
