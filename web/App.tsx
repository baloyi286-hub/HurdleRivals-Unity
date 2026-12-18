            <label className="w-full text-xs font-bold text-sky-200" htmlFor="player-name">PLAYER NAME</label>
            <input id="player-name" type="text" maxLength={20} value={playerName}
              onChange={e => setPlayerName(e.target.value)}
              placeholder="Enter your name" autoComplete="off"
              className="w-full rounded-lg border-2 border-sky-400 bg-slate-800 text-white px-3 py-2 font-bold focus:border-yellow-300 focus:outline-none" />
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
                onClick={initGame}
                autoFocus
                data-testid="start-button"
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm border-2 border-white shadow-lg flex items-center justify-center gap-2">
                <Play size={20} />
                START RACE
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
            <div className="w-full grid grid-cols-2 gap-2 shrink-0">
              <button type="button" onClick={() => setMultiplayer(false)} className={`min-h-[42px] rounded-xl border-2 font-black text-sm ${!multiplayer?'bg-amber-400 border-white text-slate-950':'bg-slate-800 border-slate-500 text-white'}`}>SINGLE PLAYER</button>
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
                {controllerQr ? <img src={controllerQr} alt="Scan to connect phone controllers" className="w-36 h-36 rounded-lg bg-white p-1" /> :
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
                onClick={initGame}
                autoFocus
                data-testid="start-button"
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm border-2 border-white shadow-lg flex items-center justify-center gap-2">
                <Play size={20} />
                START RACE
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
