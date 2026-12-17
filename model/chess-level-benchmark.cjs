// Chess level benchmark: mate-in-1 puzzles + move timing per level.
// Baseline for CC0 training candidate: candidate must beat Hard/Expert here + self-play before shipping.
const G=require("../desktop/two-player-games.cjs");
const {chBestMove,chLegal,CH_START}=G._test;
// Black to move, mate in 1 (Qh4# pattern variants): construct from fool's mate
function board(str){return str.split("")}
const puzzles=[
 {name:"fools-mate Qd8-h4",state:{board:board("rnbqkbnrpppp.ppp............p.........P......P..PPPPP..PRNBQKBNR"),castling:"KQkq",ep:-1},expectTo:"h4"},
];
let out={levels:{},puzzles:[]};
for(const lvl of ["easy","medium","hard","expert"]){
  let hits=0;const t0=Date.now();let moves=0;
  for(let i=0;i<20;i++){const st={board:CH_START.slice(),castling:"KQkq",ep:-1};const m=chBestMove(st,lvl);if(m)moves++;}
  const ms=(Date.now()-t0)/20;
  for(const p of puzzles){let h=0;for(let i=0;i<10;i++){const m=chBestMove(JSON.parse(JSON.stringify(p.state)),lvl);const to="abcdefgh"[m.to%8]+(8-Math.floor(m.to/8));if(to===p.expectTo)h++;}hits=h;}
  out.levels[lvl]={avgMoveMs:Math.round(ms),mateIn1HitsOf10:hits,legalOpeningMoves:moves};
}
console.log(JSON.stringify(out,null,2));
