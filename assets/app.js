/* =========================================================
   FIREBASE
========================================================= */

import { initializeApp }
from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
  getDatabase,
  ref,
  set,
  update,
  get,
  onValue,
  remove,
  push,
  runTransaction
}
from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBreTSe1m0-xlbF4aupnU5isRZCihR25IE",
  authDomain: "formwheel.firebaseapp.com",
  databaseURL: "https://formwheel-default-rtdb.firebaseio.com",
  projectId: "formwheel",
  storageBucket: "formwheel.firebasestorage.app",
  messagingSenderId: "431583088241",
  appId: "1:431583088241:web:74e0e34ea1e3e1170c55d0",
  measurementId: "G-T372YXDF8D"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
import {getAuth,onAuthStateChanged,signInAnonymously} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
const auth=getAuth(app);
let signing;
function authenticate(){
 if(auth.currentUser)return Promise.resolve(auth.currentUser.uid);
 if(!signing)signing=new Promise((resolve,reject)=>{const stop=onAuthStateChanged(auth,user=>{stop();if(user)resolve(user.uid);else signInAnonymously(auth).then(c=>resolve(c.user.uid),reject)},reject)}).finally(()=>{signing=null});
 return signing;
}
const roomPath=code=>"vaultRoomsV2/"+code;
const slots=Array.from({length:6},(_,i)=>"s"+i);
const ownSlot=data=>slots.find(k=>data?.slots?.[k]?.uid===playerId);



/* =========================================================
   LOCAL VAULT
========================================================= */

const SAVE_KEY = "formwheel_vault_save_v1";

const treasureList = [
  {id:"silver",icon:"🪙",name:"은화",rarity:"일반"},
  {id:"emerald",icon:"💚",name:"에메랄드",rarity:"희귀"},
  {id:"sapphire",icon:"💎",name:"사파이어",rarity:"영웅"},
  {id:"crown",icon:"👑",name:"황금 왕관",rarity:"전설"},
  {id:"crystal",icon:"🔮",name:"신비한 수정",rarity:"전설"},
  {id:"ring",icon:"💍",name:"왕의 반지",rarity:"영웅"},
  {id:"idol",icon:"🗿",name:"고대 우상",rarity:"희귀"},
  {id:"star",icon:"🌟",name:"별의 보물",rarity:"신화"}
];

let vault = loadVault();

function defaultVault(){
  return {
    money:0,
    level:1,
    xp:0,
    keys:0,
    defense:1,
    games:0,
    treasures:[],
    totalEarned:0
  };
}

function loadVault(){
  try{
    const saved=JSON.parse(localStorage.getItem(SAVE_KEY));
    const base=defaultVault();
    if(!saved||typeof saved!=="object"||Array.isArray(saved))return base;
    for(const key of ["money","level","xp","keys","defense","games","totalEarned"]){
      if(Number.isSafeInteger(saved[key])&&saved[key]>=base[key])base[key]=saved[key];
    }
    base.treasures=Array.isArray(saved.treasures)?[...new Set(saved.treasures.filter(id=>treasureList.some(t=>t.id===id)))]:[];
    base.appliedRewards=Object.create(null);
    if(saved.appliedRewards&&typeof saved.appliedRewards==="object"&&!Array.isArray(saved.appliedRewards)){
      for(const [key,value] of Object.entries(saved.appliedRewards))if(value===true)base.appliedRewards[key]=true;
    }
    return base;
  }catch(e){
    return defaultVault();
  }
}

function saveVault(){
  try{localStorage.setItem(SAVE_KEY,JSON.stringify(vault));}catch{console.warn("개인 금고 저장 실패");}
  updateUI();
}

window.resetLocalVault=()=>{
  vault=defaultVault();
  saveVault();
};


/* =========================================================
   SCREEN
========================================================= */

window.showScreen=function(id){
  document.querySelectorAll(".screen")
    .forEach(x=>x.classList.remove("active"));

  document.getElementById(id)?.classList.add("active");

  if(id==="myVaultScreen") updateUI();
};


/* =========================================================
   UI
========================================================= */

function updateUI(){

  document.getElementById("topMoney").textContent =
    vault.money.toLocaleString();

  document.getElementById("homeVaultMoney").textContent =
    vault.money.toLocaleString();

  document.getElementById("homeVaultLevel").textContent =
    "VAULT LEVEL "+vault.level;

  document.getElementById("homeKeys").textContent=vault.keys;
  document.getElementById("homeTreasures").textContent=vault.treasures.length;
  document.getElementById("homeDefense").textContent=vault.defense;
  document.getElementById("homeGames").textContent=vault.games;

  document.getElementById("myVaultMoney").textContent=
    vault.money.toLocaleString();

  document.getElementById("myVaultLevel").textContent=
    "VAULT LEVEL "+vault.level;

  document.getElementById("myKeys").textContent=vault.keys;
  document.getElementById("myDefense").textContent=vault.defense;
  document.getElementById("myTreasures").textContent=vault.treasures.length;
  document.getElementById("myGames").textContent=vault.games;

  document.getElementById("itemKeys").textContent=vault.keys;
  document.getElementById("itemDefense").textContent=vault.defense;

  const need=vault.level*100;
  document.getElementById("xpText").textContent=
    `${vault.xp} / ${need} XP`;

  document.getElementById("xpBar").style.width=
    Math.min(100,vault.xp/need*100)+"%";

  renderTreasures("treasureGrid");
  renderTreasures("homeTreasuresGrid");
}

function renderTreasures(id){

  const el=document.getElementById(id);
  if(!el)return;

  el.innerHTML="";

  treasureList.forEach(t=>{

    const owned=vault.treasures.includes(t.id);

    const div=document.createElement("div");
    div.className="slot";

    div.innerHTML=`
      <div class="slot-icon">${owned?t.icon:"❔"}</div>
      <div class="slot-name">${owned?t.name:"미발견"}</div>
      <div class="slot-rarity">${owned?t.rarity:"???"}</div>
    `;

    el.appendChild(div);
  });
}

updateUI();


/* =========================================================
   ROOM STATE
========================================================= */

let roomCode=null;

// Authenticated UID, not an independently forgeable local player ID.
let playerId=null,playerSlot=null,roomBusy=false,advancing=false;
let playerName="";
let isHost=false;
let roomListener=null;

function freshGameState(){
  return {
    score:0,
    round:1,
    bank:0,
    keys:0,
    active:true
  };
}

let gameState=freshGameState();


/* =========================================================
   ROOM
========================================================= */

function randomCode(){
  return String(Math.floor(1000+Math.random()*9000));
}

window.createRoom=async function(){
 const name=document.getElementById("hostName").value.trim().slice(0,12);
 if(!name||roomBusy){if(!name)alert("닉네임을 입력해주세요.");return;}
 roomBusy=true;
 try{
  playerId=await authenticate();let made=false;
  for(let attempt=0;attempt<20;attempt++){
   const code=randomCode(),target=ref(db,roomPath(code));
   try{
    const result=await runTransaction(target,d=>d===null?{host:playerId,status:"lobby",createdAt:Date.now(),slots:{s0:{uid:playerId,name}}}:undefined,{applyLocally:false});
    if(result.committed){roomCode=code;playerSlot="s0";playerName=name;isHost=true;made=true;break;}
   }catch(e){if(!String(e.code||e.message).toLowerCase().includes("permission"))throw e;}
  }
  if(!made)throw Error("사용 가능한 방 코드가 없거나 Firebase 권한이 거절되었어요.");
  enterLobby();
 }catch(e){alert("방 만들기 실패: "+e.message);}finally{roomBusy=false;}
};
window.joinRoom=async function(){
 const name=document.getElementById("joinName").value.trim().slice(0,12),code=document.getElementById("joinCode").value.trim();
 if(roomBusy)return;
 if(!name||!/^\d{4}$/.test(code)){alert("닉네임과 4자리 방 코드를 입력해주세요.");return;}
 roomBusy=true;
 try{
  playerId=await authenticate();const target=ref(db,roomPath(code)),snapshot=await get(target),data=snapshot.val();
  if(!data)throw Error("존재하지 않는 방입니다.");
  let slot=ownSlot(data);
  if(!slot){
   if(data.status!=="lobby")throw Error("이미 게임이 시작된 방입니다.");
   for(const k of slots.slice(1)){
    if(data.slots?.[k])continue;
    try{const result=await runTransaction(ref(db,roomPath(code)+"/slots/"+k),v=>v===null?{uid:playerId,name}:undefined,{applyLocally:false});if(result.committed){slot=k;break;}}catch(e){const current=(await get(target)).val();if(ownSlot(current)){slot=ownSlot(current);break;}if(current?.status!=="lobby")throw e;}
   }
   if(!slot)throw Error("방이 가득 찼거나 참가 권한이 거절되었어요.");
  }
  roomCode=code;playerSlot=slot;playerName=data.slots?.[slot]?.name||name;isHost=data.host===playerId;enterLobby();
 }catch(e){alert("방 참가 실패: "+e.message);}finally{roomBusy=false;}
};
function normalizeRoom(raw){
 const players={};
 for(const item of Object.values(raw.slots||{}))if(item?.uid)players[item.uid]={name:item.name,score:0,bank:0,active:!item.exit,exit:item.exit,rewards:{}};
 const rounds=Object.values(raw.rounds||{}).filter(r=>Number.isInteger(r?.number)).sort((a,b)=>a.number-b.number);
 for(const r of rounds)for(const v of Object.values(r.vaults||{})){
  const player=players[v?.openedBy],reward=v?.receipt;
  if(!player||!reward)continue;
  const key=roomCode+":"+raw.createdAt+":"+r.number+":"+v.id;
  player.score+=Number(reward.delta)||0;player.rewards[key]=reward;
 }
 for(const p of Object.values(players))if(p.exit==="escape")p.bank=Math.max(0,p.score);
 const latest=rounds.at(-1);
 return {...raw,players,round:latest?.number||0,vaults:latest?.vaults||{}};
}
async function ensureRound(data){
 if(advancing||!roomCode||!data.players[playerId]?.active)return;
 const values=Object.values(data.vaults||{}),next=data.round===0?1:values.length===6&&values.every(v=>v.openedBy)?data.round+1:0;
 if(!next||next>200)return;
 advancing=true;const code=roomCode;
 try{
  const vaults=Object.fromEntries(createVaults().map(v=>["v"+v.id,v]));
  await runTransaction(ref(db,roomPath(code)+"/rounds/"+next),v=>v===null?{number:next,vaults}:undefined,{applyLocally:false});
 }catch(e){console.warn("금고 라운드 생성 대기",e.code||e.message);}finally{advancing=false;}
}
function enterLobby(){
  try{sessionStorage.setItem("formwheel_vault_room",roomCode);}catch{}

  /* 새 방에 들어갈 때마다 게임 상태 초기화 */
  gameState=freshGameState();

  document.getElementById("lobbyCode").textContent=roomCode;

  showScreen("lobbyScreen");

  if(roomListener) roomListener();

  roomListener=onValue(
    ref(db,roomPath(roomCode)),
    snap=>{
      if(!snap.exists()){
        alert("방이 종료되었습니다.");
        stopListening();
        showScreen("roomScreen");
        return;
      }

      const data=normalizeRoom(snap.val());
      playerSlot=ownSlot(data);
      if(!playerSlot){
        alert("이 방의 참가 정보가 삭제되었습니다. 다시 참가해주세요.");
        stopListening();showScreen("roomScreen");return;
      }
      /* 방장 정보는 로비에서도 바로 반영 */
      window.__vaultHost=data.host;
      isHost=(data.host===playerId);

      renderPlayers(data.players||{});

      if(data.status==="game"){
        loadGame(data);
        void ensureRound(data);
      }
    },error=>{
      console.error(error);
      alert("방 동기화에 실패했습니다. 새로고침 후 다시 시도해주세요.");
    }
  );
}

function stopListening(){
  if(roomListener){
    roomListener();
    roomListener=null;
  }
  roomCode=null;
  playerSlot=null;isHost=false;try{sessionStorage.removeItem("formwheel_vault_room");}catch{}
}


function renderPlayers(players){

  const list=
    document.getElementById("playersList");

  const gameList=
    document.getElementById("gamePlayers");

  const entries=
    Object.entries(players);

  document.getElementById("playerCount")
    .textContent=`${entries.length} / 6`;

  list.innerHTML="";
  gameList.innerHTML="";

  entries.forEach(([id,p])=>{

    const div=document.createElement("div");
    div.className="player";

    div.innerHTML=`
      <span class="player-name">
        ${escapeHtml(p.name)}
        ${id===playerId?" (나)":""}
        ${id===dataHost()?" 👑":""}
      </span>
      <span class="player-score">
        ${Number(p.score||0)} P
      </span>
    `;

    list.appendChild(div);

    const gameDiv=div.cloneNode(true);
    gameList.appendChild(gameDiv);
  });

  document.getElementById("startGameBtn").style.display=
    isHost?"inline-block":"none";
}

function dataHost(){
  return window.__vaultHost||"";
}

function escapeHtml(s){
  return String(s)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;");
}


/* =========================================================
   START GAME
========================================================= */

window.startGame=async function(){
 if(!isHost||!roomCode)return;
 try{
  const target=ref(db,roomPath(roomCode)),data=(await get(target)).val();
  if(Object.keys(data?.slots||{}).length<2){alert("최소 2명이 필요합니다.");return;}
  await set(ref(db,roomPath(roomCode)+"/status"),"game");
 }catch(e){alert("게임 시작 실패: "+e.message);}
};
function createVaults(){

  return [
    makeVault(1),
    makeVault(2),
    makeVault(3),
    makeVault(4),
    makeVault(5),
    makeVault(6)
  ];
}

function makeVault(id){

  const r=Math.random();

  let type="coin";

  if(r<.17)type="trap";
  else if(r<.30)type="key";
  else if(r<.42)type="treasure";
  else if(r<.52)type="double";
  else if(r<.59)type="shield";

  return {
    id,
    type,
    openedBy:null,
    value:
      type==="coin" ? rand(15,55):
      type==="trap" ? rand(15,45):
      type==="key" ? 0:
      type==="treasure" ? rand(25,70):
      type==="double" ? rand(30,60):
      0
  };
}

function rand(min,max){
  return Math.floor(Math.random()*(max-min+1))+min;
}


/* =========================================================
   GAME
========================================================= */

function loadGame(data){

  window.__vaultHost=data.host;

  if(data.host===playerId){
    isHost=true;
  }

  const me=data.players?.[playerId];

  if(!me)return;

  let receiptChanged=false;vault.appliedRewards=vault.appliedRewards||{};
  for(const [key,reward] of Object.entries(me.rewards||{})){
    if(vault.appliedRewards[key])continue;
    vault.keys+=reward.keys||0;vault.defense+=reward.defense||0;
    if(reward.treasure&&!vault.treasures.includes(reward.treasure))vault.treasures.push(reward.treasure);
    vault.appliedRewards[key]=true;receiptChanged=true;
  }
  if(me.exit==="escape"){
    const id="exit:"+roomCode+":"+data.createdAt+":"+playerId;
    if(!vault.appliedRewards[id]){
      const score=Math.max(0,Number(me.score)||0);
      vault.money+=score;vault.totalEarned+=score;vault.games++;vault.xp+=Math.max(10,score);
      while(vault.xp>=vault.level*100){vault.xp-=vault.level*100;vault.level++;}
      vault.appliedRewards[id]=true;receiptChanged=true;
    }
    if(receiptChanged)saveVault();gameState.active=false;stopListening();showScreen("homeScreen");return;
  }
  if(receiptChanged)saveVault();
  gameState.score=Number(me.score||0);
  gameState.bank=Number(me.bank||0);
  gameState.round=Number(data.round||1);
  gameState.keys=vault.keys;

  document.getElementById("gameScore").textContent=
    gameState.score;

  document.getElementById("gameRound").textContent=
    gameState.round;

  document.getElementById("gameKeys").textContent=
    gameState.keys;

  document.getElementById("gameBank").textContent=
    gameState.bank;

  /* Firebase는 배열을 객체로 돌려줄 수 있어서 안전하게 배열로 변환 */
  const vaults=
    Array.isArray(data.vaults)
      ? data.vaults.filter(Boolean)
      : Object.values(data.vaults||{});

  renderPublicVaults(vaults);
  renderPlayers(data.players||{});

  showScreen("gameScreen");
}


function renderPublicVaults(vaults){

  const el=
    document.getElementById("publicVaults");

  el.innerHTML="";

  vaults.forEach(v=>{

    const opened=!!v.openedBy;

    const div=document.createElement("div");

    div.className=
      "public-vault "+
      (v.type==="double"?"special":"")+
      (opened?" opened":"");

    if(opened){

      div.innerHTML=`
        <span class="badge">OPENED</span>
        <div class="lock">📭</div>
        <h3>이미 열린 금고</h3>
        <small>${v.openedBy===playerId
          ?"내가 연 금고입니다."
          :"다른 플레이어가 먼저 가져갔습니다."}</small>
      `;

    }else{

      div.innerHTML=`
        <span class="badge">VAULT ${v.id}</span>
        <div class="lock">🔐</div>
        <h3>${vaultName(v.type)}</h3>
        <small>${vaultHint(v.type)}</small>

        <div class="actions">
          <button class="btn btn-dark"
            onclick="openPublicVault(${v.id})">
            열기
          </button>
        </div>
      `;
    }

    el.appendChild(div);
  });
}


function vaultName(type){

  return {
    coin:"💰 보물 금고",
    trap:"☠️ 함정 금고",
    key:"🔑 열쇠 금고",
    treasure:"💎 보물 금고",
    double:"🎲 더블 금고",
    shield:"🛡️ 방어 금고"
  }[type]||"🔐 미지의 금고";
}

function vaultHint(type){

  return {
    coin:"안정적인 점수",
    trap:"높은 위험",
    key:"열쇠를 발견할 수도 있습니다",
    treasure:"희귀한 보물",
    double:"성공하면 보상이 커집니다",
    shield:"금고 방어 아이템"
  }[type]||"";
}


/* =========================================================
   OPEN VAULT
========================================================= */

let opening=false;

window.openPublicVault=async function(id){
 if(!roomCode||!gameState.active||opening||gameState.round<1)return;opening=true;
 const expectedRound=gameState.round,code=roomCode,treasure=treasureList[Math.floor(Math.random()*treasureList.length)],lucky=Math.random()<.5;
 try{
  const target=ref(db,roomPath(code)+"/rounds/"+expectedRound+"/vaults/v"+Number(id));
  const result=await runTransaction(target,v=>{
    if(v===null)return null;if(v.openedBy)return;
    let delta=0,keys=0,defense=0,found="";
    if(v.type==="coin"||v.type==="treasure")delta=Number(v.value)||0;
    if(v.type==="trap")delta=-(Number(v.value)||0);
    if(v.type==="double")delta=(Number(v.value)||0)*(lucky?2:-1);
    if(v.type==="key")keys=1;if(v.type==="shield")defense=1;if(v.type==="treasure")found=treasure.id;
    return {...v,openedBy:playerId,receipt:{delta,keys,defense,treasure:found}};
  },{applyLocally:false});
  if(!result.committed)return;
  const reward=result.snapshot.val().receipt;
  showEvent("🔐","금고 개방",`${reward.delta>=0?"+":""}${reward.delta} 포인트${reward.keys?" · 열쇠 +1":""}${reward.defense?" · 방어막 +1":""}${reward.treasure?" · 보물 발견":""}`);
 }catch(e){console.error(e);alert("금고 저장에 실패했습니다. 다시 연결하면 확정된 보상을 복구합니다.");}finally{opening=false;}
};
async function restoreVaultRoom(){
 let code;try{code=sessionStorage.getItem("formwheel_vault_room");}catch{}if(!code)return;
 try{playerId=await authenticate();const data=(await get(ref(db,roomPath(code)))).val(),slot=ownSlot(data);if(!slot){try{sessionStorage.removeItem("formwheel_vault_room");}catch{}return;}roomCode=code;playerSlot=slot;playerName=data.slots[slot].name;isHost=data.host===playerId;enterLobby();}catch{console.warn("금고 방 복구 실패");}
}
restoreVaultRoom();

function showEvent(icon,title,result){

  document.getElementById("eventIcon").textContent=icon;
  document.getElementById("eventTitle").textContent=title;
  document.getElementById("eventResult").textContent=result;

  document.getElementById("eventModal")
    .classList.add("show");
}

window.closeEvent=function(){

  document.getElementById("eventModal")
    .classList.remove("show");
};


/* =========================================================
   ESCAPE
========================================================= */

window.escapeGame=async function(){
 if(!roomCode||!playerSlot||!gameState.active||opening)return;opening=true;
 const code=roomCode,slot=playerSlot;
 try{
  await set(ref(db,roomPath(code)+"/slots/"+slot+"/exit"),"escape");
  // The listener reconciles the confirmed append-only receipts and bank once.
  if(roomCode===code){const data=(await get(ref(db,roomPath(code)))).val();if(data)loadGame(normalizeRoom(data));}
 }catch(e){alert("탈출 저장 실패: "+e.message);}finally{opening=false;}
};
/* =========================================================
   UPGRADE
========================================================= */

window.upgradeVault=function(){

  const cost=vault.level*250;

  if(vault.money<cost){
    alert(`금고 업그레이드에는 ${cost}점이 필요합니다.`);
    return;
  }

  vault.money-=cost;
  vault.level++;
  vault.defense++;

  saveVault();

  alert(
    `🔐 금고 레벨이 ${vault.level}로 상승했습니다!`
  );
};


/* =========================================================
   ROOM UTILS
========================================================= */

window.copyRoomCode=async function(){

  if(!roomCode)return;

  try{await navigator.clipboard.writeText(roomCode);alert("방 코드가 복사되었습니다.");}catch{window.prompt("방 코드를 직접 복사하세요.",roomCode);}
};


window.leaveRoom=async function(){
 const code=roomCode,slot=playerSlot;
 if(!code||!slot)return;
 try{
  // The host may close the lobby; a guest may remove only their own seat.
  if(isHost)await remove(ref(db,roomPath(code)));
  else await remove(ref(db,roomPath(code)+"/slots/"+slot));
  stopListening();showScreen("roomScreen");
 }catch(e){alert("방 나가기 실패: "+e.message);}
};
/* =========================================================
   CONFIRM
========================================================= */

function confirmAction(title,text,action){

  document.getElementById("confirmTitle").textContent=title;
  document.getElementById("confirmText").textContent=text;

  const btn=
    document.getElementById("confirmButton");

  btn.onclick=()=>{
    closeConfirm();
    action();
  };

  document.getElementById("confirmModal")
    .classList.add("show");
}

window.closeConfirm=function(){
  document.getElementById("confirmModal")
    .classList.remove("show");
};


/* =========================================================
   TAB VISIBILITY
========================================================= */

document.addEventListener("visibilitychange",()=>{
  if(!document.hidden){
    updateUI();
  }
});
