import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createGame} from '../dist/game.js';
import {validAnswer,correctAnswer,questionPool,answerText} from '../dist/questions.js';
import {cardPreview,attackValue} from '../dist/rules.js';
import {testAnswer} from './answer_helpers.mjs';
const data=JSON.parse(readFileSync(new URL('../dist/data.json',import.meta.url)));
assert.equal(data.questions.length,464);assert.equal(new Set(data.questions.map(q=>q.question)).size,464);
const grading=[];
for(const q of data.questions){
 assert.equal(q.steps.length,2);assert.ok(q.pitfall&&q.hint&&q.explanation);
 if(['choice','boolean'].includes(q.kind))assert.equal(new Set(q.options).size,q.options.length);
 for(const yes of [true,false]){
  const value=testAnswer(q,yes);assert.ok(validAnswer(q,value),q.id);assert.equal(correctAnswer(q,value),yes,q.id);assert.ok(answerText(q,value));
  const g=createGame(data);g.start('solo');const s=g.state,p=s.players[0];
  const id=Object.keys(data.cards).find(id=>data.cards[id].topic===q.topic&&data.cards[id].difficulty===1);
  p.hand=[id];p.energy=10;s.enemy.hp=99999;s.enemy.questionTier=q.difficulty;s.seen=data.questions.filter(x=>x.id!==q.id).map(x=>x.id);
  g.apply(0,{type:'prepare',index:0});assert.equal(s.pending.question.id,q.id);
  g.apply(0,{type:'answer',answer:value});assert.equal(s.result.correct,yes);assert.deepEqual(s.result.choice,value);assert.equal(s.seen.filter(x=>x===q.id).length,1);
  grading.push({id:q.id,value,correct:s.result.correct});
 }
}
const online=JSON.parse(execFileSync('python3',[fileURLToPath(new URL('./question_fixture.py',import.meta.url))],{encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}}));assert.deepEqual(grading,online);
const g=createGame(data);g.start('coop',['knight','knight']);let s=g.state;
g.apply(0,{type:'prepare',index:0});g.apply(1,{type:'prepare',index:0});assert.notEqual(s.pendingByPlayer[0].question.id,s.pendingByPlayer[1].question.id);
// Reserve a known choice question to exercise elimination without random type assumptions.
g.start('solo');s=g.state;s.pendingByPlayer[0]={id:'q1',index:0,cardId:'strike',targetId:s.enemy.id,question:data.questions[0],eliminated:[]};
g.apply(0,{type:'talent',pendingId:'q1'});assert.equal(s.players[0].talentUsed,true);const removed=s.pendingByPlayer[0].eliminated[0];assert.notEqual(removed,data.questions[0].answer);
const before=structuredClone(s);assert.throws(()=>g.apply(0,{type:'answer',answer:removed}));assert.deepEqual(s,before);assert.throws(()=>g.apply(0,{type:'talent',pendingId:'q1'}));
g.apply(0,{type:'cancel',pendingId:'q1'});assert.equal(s.players[0].talentUsed,true);
g.start('solo',['mage']);s=g.state;g.apply(0,{type:'prepare',index:0});g.apply(0,{type:'talent',pendingId:s.pending.id});assert.ok(s.pending.hint);assert.equal(s.players[0].energy,3);
// Consume the full bank in one run. Exhaustion never silently reuses an answered item.
g.start('solo');s=g.state;s.enemy.hp=999999;
for(let i=0;i<464;i++){s.players[0].hand=['strike'];s.players[0].energy=3;g.apply(0,{type:'prepare',index:0});const q=s.pending.question;assert.equal(s.seen.includes(q.id),false);g.apply(0,{type:'answer',answer:testAnswer(q,i%2===0)});}
assert.equal(new Set(s.seen).size,464);s.players[0].hand=['strike'];s.players[0].energy=3;const exhausted=structuredClone(s);assert.throws(()=>g.apply(0,{type:'prepare',index:0}),/未答題目已用完/);assert.deepEqual(s,exhausted);
for(const tier of [1,2,3]){s.seen=[];s.pendingByPlayer=[null];assert.ok(questionPool(data,s,'資料結構',tier).every(q=>q.difficulty>=tier));}
const p={strength:3,shield:20,dexterity:4},e={vulnerable:2};
for(const c of Object.values(data.cards).filter(c=>c.type==='attack')){const preview=cardPreview(c,p,e);assert.equal(preview.value,attackValue(c,p,e));assert.match(preview.description,new RegExp(`造成 ${preview.value} 點傷害`));assert.equal(preview.direction,'raised');assert.equal(cardPreview(c,p,e,{base:true}).value,c.value);}
assert.equal(cardPreview(data.cards.guard,p,e).value,14);
for(const [kind,bad] of [['numeric',['','1+2','12 cycles','NaN','Infinity','0x10',12]],['order',[[0,0,1],['0',1,2],[0,1],[-1,0,1]]]]){
 const q=kind==='numeric'?{kind,options:[],answer:12}:{kind,options:['a','b','c'],answer:[0,1,2]};for(const value of bad)assert.equal(validAnswer(q,value),false);
}
console.log('464 unique questions, 928 JS/Python grading cases, full-bank nonrepetition, reservations, talents, invalid inputs, and live card values passed.');
