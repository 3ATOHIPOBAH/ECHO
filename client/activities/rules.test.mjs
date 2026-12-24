import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initial,legal,move} from './rules.ts';
test('tic: occupied, win, game over',()=>{
 let s=move(initial('tic'),0,0);
 assert.equal(move(s,0,0),null);
 for(const i of [3,1,4,2])s=move(s,i,0);
 assert.equal(s.winner,1);assert.equal(move(s,8,0),null);
});
test('checkers: forced capture sequence and crown',()=>{
 const s=initial('check');assert.equal(legal(s).length,7);
 s.cells.fill(0);s.cells[33]=1;s.cells[26]=-1;s.cells[12]=-1;
 assert.equal(move(s,33,24),null);
 const t=move(s,33,19);assert.equal(t.forced,19);assert.equal(t.turn,1);
 const end=move(t,19,5);assert.equal(end.cells[5],2);assert.equal(end.winner,1);
});
test('golf: collision, bounds, hole, determinism',()=>{
 const s=initial('golf');
 assert.equal(move(s,-1,50),null);
 const t=move(s,354,120);assert.ok(t.cells[0]<175);assert.deepEqual(t,move(s,354,120));
 s.cells[0]=300;assert.equal(move(s,354,120).winner,1);
});
