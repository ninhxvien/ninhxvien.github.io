import {solveHint,stateKey} from './hint-solver.js';
self.onmessage=({data})=>{try{self.postMessage(solveHint(data.state,data.level,data.options));}catch{self.postMessage({status:'UNKNOWN',reason:'worker-error',key:stateKey(data.state)});}};
