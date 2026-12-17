const allowed=new Set(["https://screw.games","https://suzysays.space"]);
function reply(e){if(e.source!==parent||!allowed.has(e.origin)||e.data!=='check-game')return;
if(document.querySelector('#face'))parent.postMessage('game-ready',e.origin)}
addEventListener('message',reply)