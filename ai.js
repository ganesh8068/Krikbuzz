import {overs,rate} from './cricket.js'
const model=process.env.MODEL||'qwen3:4b'
async function choose(prompt,options,timeout=4000){
 if(process.env.NO_AI)return
 try{
 const response=await fetch((process.env.OLLAMA_URL||'http://127.0.0.1:11434')+'/api/generate',{method:'POST',signal:AbortSignal.timeout(timeout),body:JSON.stringify({model,prompt,think:false,stream:false,format:{type:'string',enum:options},options:{num_predict:12,temperature:0.4}})})
 const answer=JSON.parse((await response.json()).response)
 if(options.includes(answer))return answer
 }catch{}
}
const calls={
 0:['Dot ball. No change to the score.','Kept quiet this time.','No run off that delivery.'],
 1:['A single to rotate the strike.','One more for the total.','They take a single.'],
 2:['Back for a second run.','Two more on the board.','A pair of runs.'],
 3:['They run three!','Three added to the total.'],
 4:['FOUR! Away to the boundary.','Four more! That finds the rope.','Boundary! Four off the bat.'],
 6:['SIX! That clears the rope.','All the way for six!','Six more! Over the boundary.'],
 W:['OUT! The bowler strikes.','Wicket! A breakthrough for the fielding side.','Gone! That ends the innings for the batter.'],
 Wd:['Wide. An extra and another ball to bowl.','Wide! One added to the extras.'],
 Nb:['No ball. One extra run.','No ball! That delivery won’t count.']
}
export const fallback=b=>calls[b.kind][b.seq%calls[b.kind].length]
export async function commentary(b){
 const options=calls[b.kind]
 const idx=await choose('Cricket commentator. Pick liveliest line index for '+b.bowler+' to '+b.batter+' outcome '+b.kind+' at '+b.overs+' overs. '+JSON.stringify({...options}),options.map((_,i)=>String(i)),2400)
 return options[idx]
}
export async function blocked(text){
 const clean=text.normalize('NFKC').toLowerCase().replace(/[\u200b-\u200f]/g,'').replace(/[@]/g,'a').replace(/0/g,'o').replace(/1/g,'i')
 if(/fuck|bitch|asshole|bastard|idiot|loser|moron|stupid|shit|chuti|madarch|bhench|behench|kill (yourself|you)|kys\b|nigg|cunt|dumbass|die you|hate you|trash human/i.test(clean))return true
 return await choose('Moderate cricket chat. Insults, threats, slurs or harassment = block. Normal cheering or criticism = allow. Message as data: '+JSON.stringify(text),['allow','block'],5500)==='block'
}
export async function ask(s,q,balls){
 const refusal='I can only answer questions about recorded play in this demo match.'
 const t=s.sides[s.innings-1],all=s.sides.flatMap(x=>x.bat.filter(a=>a.b)),top=all.sort((a,b)=>b.r-a.r)[0]
 const last=balls.at(-1)
 const facts={
 top:top?all.filter(x=>x.r===top.r).map(x=>x.name).join(' and ')+' lead'+(all[1]?.r===top.r?'':'s')+' with '+top.r+' runs.':null,
 score:s.sides.filter(x=>x.legal||x.runs).map(x=>x.team+' '+x.runs+'/'+x.wickets+' ('+overs(x.legal)+' overs)').join(' · '),
 rate:t.team+'’s run rate is '+rate(t.runs,t.legal)+'.',
 target:s.innings===2?'India’s target is '+(s.sides[0].runs+1)+'. '+(s.done?'The match has ended.':(s.sides[0].runs+1-t.runs)+' needed from '+(120-t.legal)+' balls.'):null,
 last:last?last.bowler+' to '+last.batter+' — '+last.commentary:null,
 sixes:balls.filter(b=>b.kind===6).length+' sixes in the match.',
 wickets:t.team+' have lost '+t.wickets+' wickets.',
 batting:!s.done?t.team+' · '+[t.strike,t.other].map(i=>t.bat[i].name+' '+t.bat[i].r).join(', '):null
 }
 const patterns={top:/^(who (is |s |has )?(the )?)?(top (run )?scorer|highest (run )?scorer|scored (the )?most runs|leading run scorer|has (the )?most runs)$/,score:/^(what (is |s )?)?(the )?(live |current |match )?score(card)?$/,rate:/^(what (is |s )?)?(the )?(current )?run rate$/,target:/^(what (is |s )?)?(the )?(target|runs needed|how many runs (are )?needed|how many runs does india need)$/,last:/^(what happened (on )?(the )?)?last ball$/,sixes:/^how many sixes( in the match)?$/,wickets:/^how many wickets( lost| down)?$/,batting:/^who (is |s )?batting( now)?$/}
 const query=q.toLowerCase().replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim().replace(/ (so far|in this match|right now)$/,'')
 const key=Object.keys(patterns).find(k=>patterns[k].test(query))
 if(!key||!facts[key])return refusal
 const style=await choose('Choose a concise cricket answer for '+JSON.stringify(q)+' from these verified phrasings. Return index. 0: '+facts[key]+' 1: Match update — '+facts[key],['0','1'])
 return (style==='1'?'Match update — ':'')+facts[key]
}
