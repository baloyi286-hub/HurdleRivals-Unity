// tslint:disable
/* eslint-disable */
import {
  Info,
  Play,
  RotateCw,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import QRCode from 'qrcode';
import {useRunnerAssets} from './components/runnerAssets';
import {
  AthletePortrait,
  VerticalPowerMeter,
} from './components/BroadcastPortraits';
import {
  FloatingStick,
  TapButton,
  createTouchState,
  useTouchMode,
  useTouchReset,
} from './components/TouchControls';
import {HEATS, THEME, TOTAL_LEVELS, getConfig} from './constants';
import {Game} from './Game';
import {createInitialInputSnapshot, type InputSnapshot} from './input';
import type {AthleteId, RaceHudSnapshot} from './types';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  GameState,
  MenuOverlay,
  gameAudio,
  useIsMobile,
} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
} from './utils/usePlayground';

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

const DEFAULT_HUD: RaceHudSnapshot = {
  playerId: 'john',
  rivalId: 'mary',
  playerProgress: 0,
  rivalProgress: 0,
  playerScore: 0,
  rivalScore: 0,
  powerMeter: 18,
  surgeActive: false,
  surgeReady: false,
  shoveReady: false,
  leadMeters: 0,
  rank: 1,
  streak: 0,
  countdownLabel: '3',
  calloutText: '',
  calloutTone: 'gold',
  calloutId: 0,
  heatName: HEATS[0].name,
  playerStatusTag: '',
  rivalStatusTag: '',
};

export default function App({initialMultiplayer=false,onCareer}:{initialMultiplayer?:boolean;onCareer?:()=>void}={}) {
  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const models=useRunnerAssets(['john','mary']);
  const isMobile = useIsMobile();
  const sharedInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      assetsReady:models.ready,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = Math.min(initialLevel, TOTAL_LEVELS);
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [gameKey, setGameKey] = useState(0);
  const [multiplayer, setMultiplayer] = useState(initialMultiplayer);
  const [controllerQr, setControllerQr] = useState('');
  const controllerUrl = window.AndroidBridge?.getControllerUrl() ?? '';
  useEffect(() => {
    if (!multiplayer || !controllerUrl || !controllerUrl.startsWith('http')) {setControllerQr(''); return;}
    QRCode.toDataURL(controllerUrl, {width:220,margin:2,color:{dark:'#081c30',light:'#ffffff'}})
      .then(setControllerQr).catch(() => setControllerQr(''));
  }, [multiplayer,controllerUrl]);
  const [selectedAthlete, setSelectedAthlete] = useState<AthleteId>('john');
  const [playerName, setPlayerName] = useState(() => localStorage.getItem('hurdle-rivals-player-name') ?? '');
  useEffect(() => { localStorage.setItem('hurdle-rivals-player-name', playerName); (window as any).__HURDLE_PLAYER_NAME__ = playerName.trim() || 'Player 1'; }, [playerName]);
  type ScoreEntry = {name:string; score:number; date:string};
  const [leaderboard, setLeaderboard] = useState<ScoreEntry[]>(() => {
    try {const data=JSON.parse(localStorage.getItem('hurdle-rivals-tv-leaderboard')||'[]'); return Array.isArray(data)?data:[];} catch {return [];}
  });
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [hud, setHud] = useState<RaceHudSnapshot>(DEFAULT_HUD);
  const [phoneNames, setPhoneNames] = useState(['Player 1','Player 2']);
  const recordedRunRef = useRef(-1);
  useEffect(() => {
    if (!multiplayer || !window.AndroidBridge) return;
    const update=()=>{
      try {
        const snapshot=JSON.parse(window.AndroidBridge!.getControllerState());
        setPhoneNames(prev=>[String(snapshot['1']?.name||prev[0]).slice(0,20),String(snapshot['2']?.name||prev[1]).slice(0,20)]);
      } catch {}
    };
    update();const timer=window.setInterval(update,350);
    return ()=>window.clearInterval(timer);
  },[multiplayer]);
  useEffect(() => {
    if (!['LEVEL_COMPLETE','VICTORY','GAME_OVER'].includes(gameState.status) || recordedRunRef.current===gameKey) return;
    recordedRunRef.current=gameKey;
    const entries:ScoreEntry[] = multiplayer
      ? [{name:phoneNames[0]||'Player 1',score:Math.max(0,Math.round(hud.playerScore)),date:new Date().toISOString()},
         {name:phoneNames[1]||'Player 2',score:Math.max(0,Math.round(hud.rivalScore)),date:new Date().toISOString()}]
      : [{name:playerName.trim()||(selectedAthlete==='john'?'John':'Mary'),score:Math.max(0,Math.round(gameState.score)),date:new Date().toISOString()}];
    setLeaderboard(previous=>{
      const next=[...previous,...entries].sort((a,b)=>b.score-a.score).slice(0,20);
      localStorage.setItem('hurdle-rivals-tv-leaderboard',JSON.stringify(next));
      return next;
    });
    setShowLeaderboard(true);
  },[gameState.status,gameState.score,gameKey,multiplayer,phoneNames,playerName,selectedAthlete,hud.playerScore,hud.rivalScore]);
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);
  const [assistOn, setAssistOn] = useState(false);
  const assistOnRef = useRef(assistOn);
  assistOnRef.current = assistOn;

  const [showDesktopHint, setShowDesktopHint] = useState(true);

  // Reset touch state whenever game status, visibility, or pause menu changes
  useTouchReset(touchRef, gameState.status, showTouchControls, isGameMenuOpen);

  // Load stylized Google Fonts for cartoon sports broadcast look
  useEffect(() => {
    const id = 'hurdle-rivals-fonts';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Bungee&family=Fredoka:wght@500;700;800&display=swap';
      document.head.appendChild(link);
    }
    gameAudio.setVolume(getConfig('defaultSfxVolume'));
  }, []);

  // Auto-hide desktop control hint after 5 seconds of gameplay
  useEffect(() => {
    if (gameState.status !== 'PLAYING') return;
    setShowDesktopHint(true);
    const timer = window.setTimeout(() => setShowDesktopHint(false), 5500);
    return () => window.clearTimeout(timer);
  }, [gameState.status, gameKey]);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandleBackKey = ['PLAYING', 'PAUSED'].includes(gameState.status);
    (window as unknown as Record<string, unknown>).canHandleBackKey =
      canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status]);

  useEffect(() => {
    (window as any).__HURDLE_RACING__ = gameState.status === 'PLAYING' && !isGameMenuOpen && !isHowToPlayOpen && !showLeaderboard;
    (window.AndroidBridge as any)?.setRaceInputMode?.((window as any).__HURDLE_RACING__);
    if ((window as any).__HURDLE_RACING__ && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [gameState.status,isGameMenuOpen,isHowToPlayOpen,showLeaderboard]);

  // Android TV: D-pad navigation for all HTML menus and result/leaderboard dialogs.
  // Capture before the gameplay keyboard handler consumes arrow/Enter keys.
  useEffect(() => {
    if (!('AndroidBridge' in window)) return;
    const focusFirst = () => {
      const modal = document.querySelector('[role="dialog"]') ??
        document.querySelector('.fixed.z-50, .fixed.z-40');
      const root = modal ?? document;
      const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
        .filter(b => b.getClientRects().length > 0);
      const preferred = buttons.find(b => /dismiss|continue|next heat|play again|try again|start race/i.test(b.textContent ?? ''));
      (preferred ?? buttons[0])?.focus({preventScroll:true});
    };
    const timer = window.setTimeout(focusFirst, 100);
    const handler = (event: KeyboardEvent) => {
      const keys = ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter',' ','NumpadEnter'];
      if (!keys.includes(event.key)) return;
      // During active gameplay, leave directional controls with the racer unless a menu is open.
      if (gameState.status === 'PLAYING' && !isGameMenuOpen && !isHowToPlayOpen && !showLeaderboard) {
        if (['Enter','NumpadEnter',' '].includes(event.key)) event.preventDefault();
        return;
      }
      if (document.activeElement instanceof HTMLInputElement && !['ArrowDown','ArrowUp','Enter','NumpadEnter'].includes(event.key)) return;
      const buttons = Array.from(document.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'))
        .filter(b => {const r=b.getBoundingClientRect(); const st=getComputedStyle(b); return r.width>0 && r.height>0 && st.visibility!=='hidden' && st.display!=='none';});
      if (!buttons.length) return;
      const current = document.activeElement as HTMLElement;
      if (current instanceof HTMLInputElement && (event.key === 'Enter' || event.key === 'NumpadEnter')) { event.preventDefault(); current.blur(); return; }
      if (event.key === 'Enter' || event.key === 'NumpadEnter' || event.key === ' ') {
        if (current instanceof HTMLButtonElement && buttons.includes(current)) {
          event.preventDefault(); event.stopImmediatePropagation(); current.click();
        } else {event.preventDefault(); event.stopImmediatePropagation(); focusFirst();}
        return;
      }
      event.preventDefault(); event.stopImmediatePropagation();
      const active = buttons.includes(current) ? current : null;
      if (!active) {focusFirst(); return;}
      const a=active.getBoundingClientRect(), ax=a.left+a.width/2, ay=a.top+a.height/2;
      const horizontal=event.key==='ArrowLeft'||event.key==='ArrowRight';
      const sign=event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:1;
      const candidates=buttons.filter(b=>b!==active).map(b=>{
        const r=b.getBoundingClientRect(), dx=r.left+r.width/2-ax, dy=r.top+r.height/2-ay;
        const primary=(horizontal?dx:dy)*sign, secondary=Math.abs(horizontal?dy:dx);
        return {b,score:primary+secondary*2,primary};
      }).filter(x=>x.primary>3).sort((a,b)=>a.score-b.score);
      (candidates[0]?.b ?? active).focus({preventScroll:true});
    };
    window.addEventListener('keydown',handler,true);
    return ()=>{window.clearTimeout(timer);window.removeEventListener('keydown',handler,true);};
  },[gameState.status,isGameMenuOpen,isHowToPlayOpen,multiplayer,showLeaderboard]);

  // --- Game Init / Run Control ---
  const startRun = useCallback(
    (level: number, score: number) => {
      if(!models.ready)return;
      const clampedLevel = Math.min(TOTAL_LEVELS, Math.max(1, level));
      levelStartScoreRef.current = score;
      prevLevelRef.current = clampedLevel;
      runWonRef.current = false;
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setHud({
        ...DEFAULT_HUD,
        playerId: selectedAthlete,
        rivalId: selectedAthlete === 'john' ? 'mary' : 'john',
        playerScore: score,
        heatName: HEATS[clampedLevel - 1].name,
      });
      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level: clampedLevel,
        score,
      }));
      setGameKey((prev) => prev + 1);

      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk, selectedAthlete, models.ready],
  );

  // START and TRY AGAIN
  const initGame = useCallback(() => {
    gameAudio.playConfirmSelect();
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current);
    } else {
      startRun(1, 0);
    }
  }, [startRun, persistenceEnabled]);

  // PLAY AGAIN after VICTORY
  const resetGame = useCallback(() => {
    gameAudio.playConfirmSelect();
    startRun(1, 0);
  }, [startRun]);

  // Advance from LEVEL_COMPLETE to next Championship Heat
  const nextHeat = useCallback(() => {
    gameAudio.playConfirmSelect();
    const nextLv = Math.min(TOTAL_LEVELS, gameStateRef.current.level + 1);
    startRun(nextLv, gameStateRef.current.score);
  }, [startRun]);

  const retryCurrentHeat = useCallback(() => {
    gameAudio.playCrispClick();
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    startRun(gameStateRef.current.level, levelStartScoreRef.current);
  }, [startRun]);

  const quitToMenu = useCallback(() => {
    gameAudio.playCrispClick();
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setGameState((prev) => ({...prev, status: 'START'}));
  }, []);

  const toggleMenu = useCallback(() => {
    gameAudio.playCrispClick();
    if (isHowToPlayOpen) {
      setIsHowToPlayOpen(false);
      return;
    }
    setIsGameMenuOpen((prev) => !prev);
  }, [isHowToPlayOpen]);

  // --- PLAYGROUND SDK SCORE & LIFECYCLE REPORTING ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is in the URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  const isMusicPlaying =
    ['PLAYING', 'LEVEL_COMPLETE'].includes(gameState.status) &&
    !isGameMenuOpen &&
    !isHowToPlayOpen;

  const playerDisplayName = multiplayer ? phoneNames[0] : (playerName.trim() || (selectedAthlete === 'john' ? 'JOHN' : 'MARY'));
  const rivalDisplayName = multiplayer ? phoneNames[1] : (selectedAthlete === 'john' ? 'MARY' : 'JOHN');
  const currentHeat =
    HEATS[Math.min(TOTAL_LEVELS, Math.max(1, gameState.level)) - 1];

  const leadStr =
    Math.abs(hud.leadMeters) < 0.5
      ? 'TIED'
      : hud.leadMeters > 0
        ? `+${Math.round(hud.leadMeters)}m`
        : `${Math.round(hud.leadMeters)}m`;

  const calloutStyle =
    hud.calloutTone === 'gold'
      ? 'bg-amber-400 text-slate-950 border-white'
      : hud.calloutTone === 'cyan'
        ? 'bg-cyan-400 text-slate-950 border-white'
        : hud.calloutTone === 'orange'
          ? 'bg-orange-500 text-white border-amber-200'
          : 'bg-red-600 text-white border-red-200';

  return (
    <div
      style={{fontFamily: THEME.fontFamily}}
      className="fixed inset-0 overflow-hidden touch-none flex flex-col bg-sky-950 text-white select-none">
      <BackgroundMusic
        url={getConfig('backgroundMusicUrl')}
        isPlaying={isMusicPlaying}
        isMuted={musicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* BROADCAST SPORTS HUD HEADER (compact, zero 360px overflow, top-right reserved for Menu) */}
      {gameState.status === 'PLAYING' && (
        <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 bg-gradient-to-r from-slate-950/90 via-slate-900/85 to-slate-950/90 border-b-2 border-amber-400/50 z-20 shrink-0">
          {/* Left/Center Broadcast Race Strip */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            {/* Player Portrait + Score Banner */}
            <div className="flex items-center gap-1.5 bg-slate-800/90 border border-sky-400/60 rounded-full pr-2 pl-0.5 py-0.5 min-w-0">
              <AthletePortrait
                athlete={selectedAthlete}
                size={28}
                highlighted={hud.rank === 1}
              />
              <div className="flex items-center gap-1 text-[10px] sm:text-xs font-extrabold whitespace-nowrap">
                <span
                  className={
                    selectedAthlete === 'john'
                      ? 'text-sky-300'
                      : 'text-orange-300'
                  }>
                  {playerDisplayName}
                </span>
                <span className="px-1 py-0.2 rounded bg-amber-400 text-slate-950 font-black">
                  {hud.rank === 1 ? '1ST' : '2ND'}
                </span>
                <span className="text-yellow-300 font-black">
                  {hud.playerScore}
                </span>
              </div>
            </div>

            {/* Compact Track Progress Bar + Heat Pill */}
            <div className="flex items-center gap-1.5 bg-slate-800/85 border border-white/20 rounded-full px-2 py-0.5 min-w-0">
              <span className="text-[10px] sm:text-xs font-black text-amber-300 whitespace-nowrap">
                H{gameState.level}/{TOTAL_LEVELS}
              </span>
              <div className="relative w-16 sm:w-28 h-2.5 rounded-full bg-orange-950 border border-orange-400/70 overflow-visible">
                {/* Rival marker */}
                <div
                  style={{left: `${Math.round(hud.rivalProgress * 92)}%`}}
                  className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-white transition-[left] duration-75 ${
                    selectedAthlete === 'john'
                      ? 'bg-orange-500'
                      : 'bg-sky-400'
                  }`}
                />
                {/* Player marker */}
                <div
                  style={{left: `${Math.round(hud.playerProgress * 92)}%`}}
                  className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-yellow-300 z-10 transition-[left] duration-75 ${
                    selectedAthlete === 'john'
                      ? 'bg-sky-400'
                      : 'bg-orange-500'
                  }`}
                />
              </div>
              <span
                className={`text-[10px] sm:text-xs font-black whitespace-nowrap ${
                  hud.leadMeters >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}>
                {leadStr}
              </span>
            </div>

            {/* Rival Badge (hidden on narrow <400px portrait to guarantee zero overflow) */}
            <div className="hidden min-[420px]:flex items-center gap-1 bg-slate-800/80 border border-white/20 rounded-full pr-2 pl-0.5 py-0.5">
              <AthletePortrait
                athlete={hud.rivalId}
                size={24}
                highlighted={hud.rank === 2}
              />
              <span className="text-[10px] sm:text-xs font-bold text-slate-200 whitespace-nowrap">
                {rivalDisplayName}
              </span>
              {hud.rivalStatusTag && (
                <span className="text-[9px] font-black px-1 rounded bg-rose-500 text-white whitespace-nowrap">
                  {hud.rivalStatusTag}
                </span>
              )}
            </div>
          </div>

          {/* Top-Right Reserved Exclusively for Menu Button */}
          <button
            type="button"
            onClick={toggleMenu}
            aria-label="Game Menu"
            className="shrink-0 bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 font-black text-xs px-3 py-1.5 rounded-lg border-2 border-white shadow transition-transform">
            Menu
          </button>
        </header>
      )}

      {/* MAIN 3D VIEWPORT + SAFE DOM OVERLAYS */}
      <div className="flex-1 w-full min-h-0 relative overflow-hidden">
        <Game
          gameKey={gameKey}
          multiplayer={multiplayer}
          gameState={gameState}
          setGameState={setGameState}
          gameStateRef={gameStateRef}
          externalInputRef={sharedInputRef}
          touchRef={touchRef}
          assistOnRef={assistOnRef}
          selectedAthlete={selectedAthlete}
          isGameMenuOpen={isGameMenuOpen}
          isHowToPlayOpen={isHowToPlayOpen}
          onToggleMenu={toggleMenu}
          onHudUpdate={setHud}
        />

        {multiplayer && gameState.status === 'PLAYING' && <div className="absolute inset-x-0 top-2 z-20 pointer-events-none flex justify-around font-black text-xl"><span className="bg-sky-700/85 px-4 rounded-xl">{phoneNames[0]} · P1</span><span className="bg-orange-600/85 px-4 rounded-xl">{phoneNames[1]} · P2</span></div>}
        {multiplayer && <div className="absolute left-1/2 top-0 bottom-0 w-1 bg-white/80 z-10 pointer-events-none" />}
        {/* Vertical Colored Power Meter (docked safely at top-right BELOW header & ABOVE touch cluster) */}
        {gameState.status === 'PLAYING' && (
          <div className="absolute right-2.5 top-3 z-20 pointer-events-none flex flex-col items-end gap-1.5">
            <VerticalPowerMeter
              value={hud.powerMeter}
              surgeActive={hud.surgeActive}
              surgeReady={hud.surgeReady}
              compact={showTouchControls || isMobile}
            />
            {hud.playerStatusTag && (
              <div className="px-2 py-0.5 rounded-full bg-slate-950/85 border border-yellow-300 text-[10px] font-black text-yellow-300 shadow">
                {hud.playerStatusTag}
              </div>
            )}
          </div>
        )}

        {/* Shove-Ready Alert Pill (top-left below header, zero overlap with touch zone) */}
        {gameState.status === 'PLAYING' && hud.shoveReady && (
          <div className="absolute left-3 top-3 z-20 pointer-events-none">
            <div className="px-2.5 py-1 rounded-full bg-orange-500 border-2 border-yellow-200 text-white text-xs font-black shadow-lg animate-pulse">
              {showTouchControls ? 'SHOVE READY!' : 'SHOVE READY! [E / SHIFT]'}
            </div>
          </div>
        )}

        {/* Centered 3-2-1-GO! Countdown Badge */}
        {gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen &&
          hud.countdownLabel && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
              <div
                style={{fontFamily: THEME.displayFont}}
                className={`px-7 py-3 rounded-2xl border-4 shadow-2xl text-4xl sm:text-5xl tracking-wider ${
                  hud.countdownLabel === 'GO!'
                    ? 'bg-emerald-500 text-white border-yellow-300 scale-110'
                    : 'bg-slate-950/85 text-yellow-300 border-amber-400'
                }`}>
                {hud.countdownLabel}
              </div>
            </div>
          )}

        {/* Dynamic Action Callout Toast (PERFECT JUMP / SHOVE / SURGE / STUMBLE) */}
        {gameState.status === 'PLAYING' &&
          !hud.countdownLabel &&
          hud.calloutText && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 pointer-events-none z-20">
              <div
                key={hud.calloutId}
                className={`px-3.5 py-1 rounded-full border-2 font-black text-xs sm:text-sm tracking-wide shadow-lg whitespace-nowrap ${calloutStyle}`}>
                {hud.calloutText}
              </div>
            </div>
          )}

        {/* Auto-hiding Desktop Control Hint (never shown when touch controls active) */}
        {gameState.status === 'PLAYING' &&
          !showTouchControls &&
          !isMobile &&
          showDesktopHint && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 pointer-events-none z-10">
              <div className="px-3 py-1 rounded-full bg-slate-950/75 border border-white/20 text-sky-100 text-xs font-semibold whitespace-nowrap">
                A/D or Arrows: Steer · Space/W: Jump · E/Shift: Push · Q: Surge
              </div>
            </div>
          )}

        {/* TWO-THUMB MOBILE TOUCH CONTROLS (HTML DOM sibling outside <Game />) */}
        {showTouchControls &&
          gameState.status === 'PLAYING' &&
          !isGameMenuOpen &&
          !isHowToPlayOpen && (
            <div className="absolute inset-0 z-30 pointer-events-none">
              <FloatingStick
                touch={touchRef}
                radius={getConfig('stickRadiusPx')}
                axis="x"
                className="left-8 w-[calc(50%-40px)] max-w-[220px] h-[42%] max-h-[180px] min-h-[120px]"
                style={{
                  bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                }}
              />
              <div
                className="absolute right-8 flex flex-wrap justify-end items-end gap-2.5 max-w-[calc(50%-40px)]"
                style={{
                  bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                }}>
                <TapButton
                  touch={touchRef}
                  name="surge"
                  className={`w-14 h-14 min-w-[48px] min-h-[48px] rounded-full border-2 font-black text-[11px] flex flex-col items-center justify-center shrink-0 shadow-lg ${
                    hud.surgeReady || hud.surgeActive
                      ? 'border-yellow-200 bg-cyan-500/85 text-slate-950 ring-2 ring-cyan-300'
                      : 'border-white/40 bg-slate-800/70 text-slate-200'
                  }`}>
                  <Zap size={16} />
                  <span>SURGE</span>
                </TapButton>
                <TapButton
                  touch={touchRef}
                  name="push"
                  className={`w-14 h-14 min-w-[48px] min-h-[48px] rounded-full border-2 font-black text-[11px] flex flex-col items-center justify-center shrink-0 shadow-lg ${
                    hud.shoveReady
                      ? 'border-yellow-200 bg-orange-500/90 text-white ring-2 ring-amber-300'
                      : 'border-orange-200/70 bg-orange-600/75 text-white'
                  }`}>
                  <span>PUSH</span>
                </TapButton>
                <TapButton
                  touch={touchRef}
                  name="jump"
                  className="w-16 h-16 min-w-[48px] min-h-[48px] rounded-full border-2 border-emerald-200 bg-emerald-500/85 text-slate-950 font-black text-xs flex items-center justify-center shrink-0 shadow-lg">
                  JUMP
                </TapButton>
              </div>
            </div>
          )}
      </div>

      {/* START SCREEN MODAL (mounted at root, fits 800x360 & 844x390 cleanly) */}
      {gameState.status === 'START' && (!autoStartPending||models.failed) && !isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md min-w-0 flex flex-col items-center bg-slate-900 border-4 border-amber-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h1
              style={{fontFamily: THEME.displayFont}}
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight text-amber-400 text-center drop-shadow">
              {getConfig('title')}
            </h1>
            <p className="text-sky-100 text-xs sm:text-sm text-center line-clamp-2 [@media(max-height:450px)]:hidden">
              Sprint the curved stadium oval, time your leaps over hurdles, and
              shove your rival to win all 3 Championship Heats!
            </p>

            <div className="w-full grid grid-cols-2 gap-2 shrink-0">
              <button type="button" onClick={() => onCareer ? onCareer() : setMultiplayer(false)} className={`min-h-[42px] rounded-xl border-2 font-black text-sm ${!multiplayer?'bg-amber-400 border-white text-slate-950':'bg-slate-800 border-slate-500 text-white'}`}>SINGLE PLAYER</button>
              <button type="button" onClick={() => setMultiplayer(true)} className={`min-h-[42px] rounded-xl border-2 font-black text-sm ${multiplayer?'bg-amber-400 border-white text-slate-950':'bg-slate-800 border-slate-500 text-white'}`}>MULTIPLAYER</button>
            </div>
            {!multiplayer && (
              <div className="w-full flex flex-col gap-1">
            <label className="w-full text-xs font-bold text-sky-200" htmlFor="player-name">PLAYER NAME</label>
            <input id="player-name" type="text" maxLength={20} value={playerName}
              onChange={e => setPlayerName(e.target.value)}
              placeholder="Enter your name" autoComplete="off"
              className="w-full rounded-lg border-2 border-sky-400 bg-slate-800 text-white px-3 py-2 font-bold focus:border-yellow-300 focus:outline-none" />
              </div>
            )}
            {multiplayer ? (
              <div className="w-full flex flex-col items-center gap-2 rounded-xl border-2 border-cyan-400 bg-slate-800/80 p-3">
                <span className="text-amber-300 font-black">CONNECT TWO PHONE CONTROLLERS</span>
                {controllerQr ? <img src={controllerQr} alt="Scan to connect phone controllers" className="w-32 h-32 shrink-0 rounded-lg bg-white p-1" /> :
                  <span className="text-rose-300 text-sm">Pairing QR unavailable. Run on Android TV with Wi-Fi enabled.</span>}
                <span className="text-xs text-sky-200 text-center break-all">{controllerUrl}</span>
                <span className="text-xs text-center">Scan on both phones, select Player 1 or Player 2 on each phone, then press Start Race.</span>
              </div>
            ) : (
            <> 
            {/* Choose runner with the remote D-pad */}
            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setSelectedAthlete('john');
                }}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl border-2 font-extrabold text-sm min-h-[48px] transition-all ${
                  selectedAthlete === 'john'
                    ? 'bg-sky-500/25 border-yellow-300 text-white shadow-md'
                    : 'bg-slate-800 border-slate-600 text-slate-300 hover:border-sky-400'
                }`}>
                <AthletePortrait
                  athlete="john"
                  size={34}
                  highlighted={selectedAthlete === 'john'}
                />
                <span>{selectedAthlete === 'john' && playerName.trim() ? playerName.trim() : 'JOHN'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setSelectedAthlete('mary');
                }}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl border-2 font-extrabold text-sm min-h-[48px] transition-all ${
                  selectedAthlete === 'mary'
                    ? 'bg-orange-500/25 border-yellow-300 text-white shadow-md'
                    : 'bg-slate-800 border-slate-600 text-slate-300 hover:border-orange-400'
                }`}>
                <AthletePortrait
                  athlete="mary"
                  size={34}
                  highlighted={selectedAthlete === 'mary'}
                />
                <span>{selectedAthlete === 'mary' && playerName.trim() ? playerName.trim() : 'MARY'}</span>
              </button>
            </div>
            </>
            )}
            <button type="button" onClick={() => setShowLeaderboard(true)} className="w-full py-2 rounded-lg border-2 border-yellow-400 bg-slate-800 text-yellow-300 font-black">🏆 LEADERBOARD</button>
            {/* Primary CTA above secondary How to Play */}
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={models.failed?models.retry:initGame}
                disabled={!models.ready&&!models.failed}
                autoFocus
                data-testid="start-button"
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm border-2 border-white shadow-lg flex items-center justify-center gap-2">
                <Play size={20} />
                {models.failed?'RETRY LOADING':models.ready?'START RACE':'LOADING ATHLETES…'}
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 font-bold text-sm sm:text-base border-2 border-slate-600 flex items-center justify-center gap-2">
                <Info size={18} />
                How to Play
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* GAME MENU / PAUSE MODAL (ONLY Resume is full-width; all secondary actions in 2-col grid) */}
      {gameState.status === 'PLAYING' && isGameMenuOpen && !isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-4 border-sky-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              style={{fontFamily: THEME.displayFont}}
              className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl text-amber-400 text-center">
              GAME MENU
            </h2>
            <p className="text-xs text-sky-200 font-semibold [@media(max-height:450px)]:hidden">
              Heat {gameState.level}/{TOTAL_LEVELS}: {currentHeat.name}
            </p>

            {/* Full-width Resume CTA */}
            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                setIsGameMenuOpen(false);
              }}
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm border-2 border-white shadow flex items-center justify-center gap-2">
              <Play size={20} />
              Resume
            </button>

            {/* All Secondary Buttons in compact 2-column grid (3 rows total) */}
            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                type="button"
                onClick={retryCurrentHeat}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-sm border-2 border-slate-600 flex items-center justify-center gap-1.5">
                <RotateCw size={16} />
                Try Level Again
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 font-bold text-sm border-2 border-slate-600 flex items-center justify-center gap-1.5">
                <Info size={16} />
                How to Play
              </button>
              <button
                type="button"
                onClick={() => {
                  const muted = gameAudio.toggleMute();
                  setSfxMuted(muted);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm border-2 border-slate-600 flex items-center justify-center gap-1.5">
                {sfxMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                SFX: {sfxMuted ? 'Off' : 'On'}
              </button>
              <button
                type="button"
                onClick={() => setMusicMuted((m) => !m)}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm border-2 border-slate-600 flex items-center justify-center gap-1.5">
                {musicMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                Music: {musicMuted ? 'Off' : 'On'}
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setAssistOn((a) => !a);
                }}
                className={`min-h-[48px] px-3 py-2 rounded-xl font-bold text-sm border-2 flex items-center justify-center ${
                  assistOn
                    ? 'bg-cyan-500/25 border-cyan-300 text-cyan-200'
                    : 'bg-slate-800 border-slate-600 text-slate-200 hover:bg-slate-700'
                }`}>
                Assist: {assistOn ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={quitToMenu}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-rose-900/70 hover:bg-rose-800 text-rose-100 font-bold text-sm border-2 border-rose-500/70 flex items-center justify-center">
                Quit to Menu
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* HOW TO PLAY OVERLAY (higher zIndex, heavily dimmed backdrop, returns cleanly to trigger screen) */}
      {isHowToPlayOpen && (
        <div className="fixed inset-0 z-50 bg-black/90 overflow-y-auto touch-auto">
          <div className="min-h-full flex flex-col items-center p-4">
            <div className="m-auto w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-4 border-amber-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
              <h2
                style={{fontFamily: THEME.displayFont}}
                className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl text-amber-400 text-center">
                HOW TO PLAY
              </h2>
              <div className="w-full space-y-2 text-xs sm:text-sm text-sky-100 bg-slate-800/90 p-3 rounded-xl border border-slate-700">
                <p>
                  <strong className="text-amber-300">Auto-Sprint &amp; Steer:</strong>{' '}
                  Runners sprint automatically! Steer across lanes with{' '}
                  <strong>A / D</strong>, <strong>Left / Right Arrows</strong>, or
                  the <strong>left touch stick</strong>.
                </p>
                <p>
                  <strong className="text-emerald-300">Timed Hurdle Jumps:</strong>{' '}
                  Tap <strong>Space / W / Up</strong> or <strong>JUMP</strong> at
                  the golden takeoff strip to clear hurdles cleanly and charge
                  your Power Meter!
                </p>
                <p>
                  <strong className="text-orange-300">Shoulder Shove:</strong>{' '}
                  Pull beside your rival and tap <strong>E / Shift / F</strong>{' '}
                  or <strong>PUSH</strong> to knock them off stride!
                </p>
                <p>
                  <strong className="text-cyan-300">Power Surge:</strong> Once
                  your Power Meter reaches 50%+, tap <strong>Q / Enter</strong>{' '}
                  or <strong>SURGE</strong> to burst ahead and smash through
                  hurdles!
                </p>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(false);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base border-2 border-white shadow">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LEVEL COMPLETE MODAL (Heat 1 & Heat 2) */}
      {gameState.status === 'LEVEL_COMPLETE' && (
        <MenuOverlay tone="victory" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-4 border-emerald-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <div className="flex items-center gap-3 [@media(max-height:450px)]:hidden">
              <AthletePortrait athlete={selectedAthlete} size={52} highlighted />
              <Trophy size={40} className="text-yellow-400" />
            </div>
            <h2
              style={{fontFamily: THEME.displayFont}}
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl text-emerald-400 text-center leading-tight">
              HEAT {gameState.level} WON!
            </h2>
            <p className="text-sky-100 text-sm text-center font-bold">
              {playerDisplayName} beat {rivalDisplayName} · Score:{' '}
              <span className="text-yellow-300">{gameState.score}</span>
            </p>
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={nextHeat}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-base border-2 border-white shadow flex items-center justify-center gap-2">
                <Play size={20} />
                NEXT HEAT
              </button>
              <button
                type="button"
                onClick={quitToMenu}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm border-2 border-slate-600">
                Quit to Menu
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* VICTORY MODAL (Championship Final Won) */}
      {gameState.status === 'VICTORY' && (
        <MenuOverlay tone="victory" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-4 border-yellow-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <div className="flex items-center gap-3 [@media(max-height:450px)]:hidden">
              <AthletePortrait athlete={selectedAthlete} size={56} highlighted />
              <Trophy size={46} className="text-yellow-400" />
            </div>
            <h2
              style={{fontFamily: THEME.displayFont}}
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl text-yellow-400 text-center leading-tight">
              CHAMPION!
            </h2>
            <p className="text-sky-100 text-sm text-center font-bold">
              {playerDisplayName} sweeps the Hurdle Rivals Cup! Final Score:{' '}
              <span className="text-yellow-300">{gameState.score}</span>
            </p>
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={resetGame}
                data-testid="start-button"
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-black text-base border-2 border-white shadow flex items-center justify-center gap-2">
                <RotateCw size={20} />
                PLAY AGAIN
              </button>
              <button
                type="button"
                onClick={quitToMenu}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm border-2 border-slate-600">
                Main Menu
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* GAME OVER MODAL (Rival crossed finish line first) */}
      {gameState.status === 'GAME_OVER' && (
        <MenuOverlay tone="danger" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-900 border-4 border-rose-500 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <div className="flex items-center gap-3 [@media(max-height:450px)]:hidden">
              <AthletePortrait athlete={hud.rivalId} size={52} highlighted />
            </div>
            <h2
              style={{fontFamily: THEME.displayFont}}
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl text-rose-400 text-center leading-tight">
              2ND PLACE!
            </h2>
            <p className="text-rose-100 text-sm text-center font-bold">
              {rivalDisplayName} edged ahead at the tape! Score:{' '}
              <span className="text-yellow-300">{gameState.score}</span>
            </p>
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={initGame}
                data-testid="start-button"
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base border-2 border-white shadow flex items-center justify-center gap-2">
                <RotateCw size={20} />
                TRY AGAIN
              </button>
              <button
                type="button"
                onClick={quitToMenu}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm border-2 border-slate-600">
                Main Menu
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}
      {showLeaderboard && (
        <div role="dialog" aria-label="Leaderboard" className="fixed inset-0 z-[100] bg-slate-950/95 flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border-4 border-yellow-400 bg-slate-900 p-5 flex flex-col gap-3">
            <h2 className="text-center text-3xl font-black text-yellow-400">🏆 LEADERBOARD</h2>
            <p className="text-center text-xs text-sky-200">Top scores saved on this TV</p>
            {leaderboard.length===0 ? <p className="text-center py-6 text-slate-300">No scores yet. Finish a race to join the leaderboard.</p> :
              <div className="flex flex-col gap-2">{leaderboard.map((entry,i)=>(
                <div key={i} className="flex justify-between items-center bg-slate-800 border border-slate-600 rounded-lg px-3 py-2">
                  <span className="font-bold text-white truncate">{i+1}. {entry.name}</span>
                  <span className="font-black text-yellow-300 ml-3">{entry.score.toLocaleString()} pts</span>
                </div>
              ))}</div>}
            <button type="button" autoFocus onClick={()=>setShowLeaderboard(false)} className="min-h-[48px] bg-amber-400 text-slate-950 rounded-xl font-black border-2 border-white">DISMISS LEADERBOARD</button>
          </div>
        </div>
      )}
    </div>
  );
}
