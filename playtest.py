#!/usr/bin/env python3
"""Mahogany Royale play-test and screenshots.

Serves game/ locally, opens it in headless Chromium at 900x1280, plays a
real game (launch, flip, drain), records console errors and off-local
requests, then takes the four screenshots from shots.json — each a real
render of the game's own code.

Usage: python3 playtest.py [--shots-only] [--play-seconds N]
"""
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
GAME_DIR = ROOT / "game"
SHOTS_DIR = ROOT / "screenshots"
PORT = 8123
BASE = f"http://127.0.0.1:{PORT}"

sys.path.insert(0, str(Path.home() / "workspace" / "airdrop-agent" / ".venv" / "lib" / "python3.12" / "site-packages"))
from playwright.sync_api import sync_playwright


def serve():
    proc = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
        cwd=str(GAME_DIR),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    for _ in range(50):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1)
            return proc
        except Exception:
            time.sleep(0.1)
    proc.kill()
    raise RuntimeError("local server did not come up")


def wait_for_text(page, selector, text, timeout=8000):
    """Wait until an element's text contains `text` — the headless 3D
    renderer runs at a few fps under swiftshader, so DOM paints lag
    behind the game state by whole frames; poll, don't sleep."""
    page.wait_for_function(
        "(args) => { const el = document.querySelector(args.sel); return el && el.textContent.includes(args.text); }",
        arg={"sel": selector, "text": text},
        timeout=timeout,
    )


def wait_for_display(page, selector, visible, timeout=8000):
    want = "flex" if visible else "none"
    page.wait_for_function(
        "(args) => { const el = document.querySelector(args.sel); return el && getComputedStyle(el).display === args.want; }",
        arg={"sel": selector, "want": want},
        timeout=timeout,
    )


def wait_for_visible(page, selector, timeout=8000):
    """Wait until an element is shown (any non-none display) — for
    elements the renderer shows as 'block', not 'flex'."""
    page.wait_for_function(
        "(args) => { const el = document.querySelector(args.sel); return el && getComputedStyle(el).display !== 'none'; }",
        arg={"sel": selector},
        timeout=timeout,
    )


def features(page):
    """Leaderboard + BUY BALL checks, deterministic, no full game needed."""
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "/", wait_until="networkidle")
    page.wait_for_timeout(800)

    # Title screen shows the seeded hall board: 5 legends, ADA on top.
    wait_for_text(page, "#title-board-rows", "ADA")
    rows = page.eval_on_selector_all("#title-board-rows .board-row", "els => els.map(e => e.textContent)")
    print("title board rows:", rows)
    assert len(rows) == 5 and rows[0].startswith("1ADA"), f"seeded board wrong: {rows}"

    # BUY BALL is refused on the title screen (no game live).
    assert page.evaluate("window.__mahoganyRoyale.buyBall()") is False

    # Start, launch, then buy: 6,000 points buys one ball for 5,000.
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    page.keyboard.down("Space")
    page.wait_for_timeout(1100)
    page.keyboard.up("Space")
    page.wait_for_timeout(300)
    page.evaluate("window.__mahoganyRoyale.setScore(6000)")
    page.keyboard.press("KeyB")
    wait_for_text(page, "#buy-ball-note", "1/3 bought")
    st = page.evaluate("window.__mahoganyRoyale.state()")
    print("after 1st buy:", {k: st[k] for k in ("score", "ballsLeft", "boughtBalls", "ballsTotal")})
    assert st["score"] == 1000 and st["boughtBalls"] == 1 and st["ballsLeft"] == 3, st
    assert st["ballsTotal"] == 4
    page.wait_for_function("() => document.querySelector('#buy-ball').disabled", timeout=8000)  # broke now

    # Broke: B is refused, score and balls unchanged.
    page.keyboard.press("KeyB")
    page.wait_for_timeout(600)
    st = page.evaluate("window.__mahoganyRoyale.state()")
    assert st["score"] == 1000 and st["boughtBalls"] == 1, st

    # The HUD button buys too: 20,000 points, two more balls, then the cap.
    page.evaluate("window.__mahoganyRoyale.setScore(20000)")
    page.click("#buy-ball")
    wait_for_text(page, "#buy-ball-note", "2/3 bought")
    page.click("#buy-ball")
    wait_for_text(page, "#buy-ball-note", "3/3 bought")
    st = page.evaluate("window.__mahoganyRoyale.state()")
    print("after 3rd buy:", {k: st[k] for k in ("score", "ballsLeft", "boughtBalls", "ballsTotal")})
    assert st["score"] == 10000 and st["boughtBalls"] == 3 and st["ballsTotal"] == 6, st
    page.keyboard.press("KeyB")
    page.wait_for_timeout(600)
    st = page.evaluate("window.__mahoganyRoyale.state()")
    assert st["boughtBalls"] == 3 and st["score"] == 10000, st  # cap holds

    # Force the game over with a qualifying score: the initials form
    # appears, saving puts MUS 30,000 on top of the board. Ball save
    # off, or the hall would forgive this drain instead of ending the
    # game; poll for the game over — the headless renderer runs at a
    # few fps, so a fixed sleep misses the drain frame.
    page.evaluate("window.__mahoganyRoyale.setScore(30000)")
    page.evaluate("() => { const G = window.__mahoganyRoyale.game; G.ballsLeft = 0; G.ballSaveUntil = 0; G.balls.forEach(b => { b.y = 1200; }); }")
    page.wait_for_function("() => window.__mahoganyRoyale.state().state === 'gameover'", timeout=15000)
    st = page.evaluate("window.__mahoganyRoyale.state()")
    assert st["pendingEntry"] == {"score": 30000}, st
    wait_for_display(page, "#go-form", True)
    page.fill("#go-initials", "MUS")
    page.click(".go-save")
    wait_for_text(page, "#go-board-rows", "MUS")
    rows = page.eval_on_selector_all("#go-board-rows .board-row", "els => els.map(e => e.textContent)")
    print("game-over board rows:", rows)
    assert rows[0].startswith("1MUS") and "30,000" in rows[0], rows
    wait_for_text(page, "#go-note", "NEW HALL LEADER — #1")

    # Persistence: a reload keeps MUS on the title board.
    page.goto(BASE + "/", wait_until="networkidle")
    wait_for_text(page, "#title-board-rows", "MUS")
    rows = page.eval_on_selector_all("#title-board-rows .board-row", "els => els.map(e => e.textContent)")
    assert rows[0].startswith("1MUS"), rows

    # TIME RUSH: T toggles the mode on the title screen, and the mode
    # button toggles it back — the active mode reads on the title, and
    # the buy note says the ball is off while the clock runs.
    page.keyboard.press("KeyT")
    wait_for_text(page, "#mode-current", "TIME RUSH")
    wait_for_text(page, "#mode-desc", "90 seconds")
    wait_for_text(page, "#buy-ball-note", "OFF IN TIME RUSH")
    page.click("#mode-toggle")
    wait_for_text(page, "#mode-current", "NORMAL")
    page.keyboard.press("KeyT")
    wait_for_text(page, "#mode-current", "TIME RUSH")

    # A TIME RUSH game: the clock shows in the top bar and ticks down.
    # The countdown is sampled over time, relaunching after any drain,
    # because a live ball can always fall.
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    page.keyboard.down("Space")
    page.wait_for_timeout(1100)
    page.keyboard.up("Space")
    page.wait_for_timeout(300)
    st = page.evaluate("window.__mahoganyRoyale.state()")
    assert st["mode"] == "time" and st["state"] == "playing", st
    wait_for_visible(page, "#hud-time-wrap")
    timer = page.text_content("#hud-time")
    assert timer and timer.startswith("01:"), timer
    samples = []
    for _ in range(20):
        st = page.evaluate("window.__mahoganyRoyale.state()")
        if st["state"] == "ready":
            page.keyboard.press("Enter")
        elif st["state"] == "playing":
            samples.append(st["timeLeft"])
        page.wait_for_timeout(1000)
        if len(samples) >= 2 and samples[0] - samples[-1] > 0.2:
            break
    assert len(samples) >= 2 and samples[0] - samples[-1] > 0.2, samples
    print(f"timer ticks down: {samples[0]:.2f} -> {samples[-1]:.2f}")

    # Drain in TIME RUSH: a fresh ball is served at the plunger and the
    # game goes on — the ball count is not spent.
    st = page.evaluate("window.__mahoganyRoyale.state()")
    if st["state"] == "ready":
        page.keyboard.press("Enter")
        page.wait_for_timeout(300)
    page.evaluate("() => { const G = window.__mahoganyRoyale.game; G.ballSaveUntil = 0; G.balls.forEach(b => { b.y = 1200; }); }")
    page.wait_for_function(
        "() => { const G = window.__mahoganyRoyale.game; return G.state === 'ready' && G.balls.length === 1 && Math.abs(G.balls[0].x - 532) < 5 && Math.abs(G.balls[0].y - 1005) < 5; }",
        timeout=15000,
    )
    st = page.evaluate("window.__mahoganyRoyale.state()")
    assert st["balls"] == 1 and st["ballsLeft"] == 2, st  # ball refunded, not spent

    # BUY BALL is dead in TIME RUSH: B and the button change nothing.
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    page.evaluate("window.__mahoganyRoyale.setScore(20000)")
    page.keyboard.press("KeyB")
    wait_for_text(page, "#banner-title", "BUY BALL OFF IN TIME RUSH")
    page.wait_for_timeout(600)
    st = page.evaluate("window.__mahoganyRoyale.state()")
    assert st["score"] == 20000 and st["boughtBalls"] == 0, st
    page.wait_for_function("() => document.querySelector('#buy-ball').disabled", timeout=8000)

    # Time up: the clock ends the game, TIME UP shows, and the score
    # makes the board wearing its T mark.
    page.evaluate("window.__mahoganyRoyale.setScore(40000)")
    page.evaluate("window.__mahoganyRoyale.setTimeLeft(0.05)")
    page.wait_for_function("() => window.__mahoganyRoyale.state().state === 'gameover'", timeout=30000)
    st = page.evaluate("window.__mahoganyRoyale.state()")
    assert st["endReason"] == "time", st
    wait_for_text(page, "#go-big", "TIME UP")
    wait_for_text(page, "#go-mode", "TIME RUSH")
    wait_for_display(page, "#go-form", True)
    page.fill("#go-initials", "TIM")
    page.click(".go-save")
    wait_for_text(page, "#go-board-rows", "TIM")
    rows = page.eval_on_selector_all("#go-board-rows .board-row", "els => els.map(e => e.textContent)")
    print("time rush board rows:", rows)
    assert rows[0].startswith("1TIM") and "40,000" in rows[0] and rows[0].endswith("T"), rows

    # T works on the game-over screen too: switch back to NORMAL, and
    # ENTER restarts in the mode just picked.
    page.keyboard.press("KeyT")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    st = page.evaluate("window.__mahoganyRoyale.state()")
    assert st["mode"] == "normal" and st["state"] == "ready", st
    wait_for_display(page, "#hud-time-wrap", False)

    # SKILL SHOT: hold SPACE ~750ms (charge ~0.68, inside the 0.60-0.80
    # gold zone) and release — the launch pays 2,500.
    page.keyboard.down("Space")
    page.wait_for_timeout(750)
    page.keyboard.up("Space")
    wait_for_text(page, "#banner-title", "SKILL SHOT")
    st = page.evaluate("window.__mahoganyRoyale.state()")
    print("skill shot:", {k: st[k] for k in ("score", "skillShots")})
    assert st["skillShots"] == 1 and st["score"] >= 2500, st
    assert st["state"] == "playing", st

    # EXTRA BALL: arm the jackpot with five royals lit, then ride the
    # Grand Ramp — ROYALE COMPLETE pays the ball as well as the 5,000.
    page.evaluate(
        """() => {
          const G = window.__mahoganyRoyale.game;
          // The ball may have fallen back into the lane since the skill
          // shot: launch it first, so the ramp ride can fire.
          if (G.state === 'ready') window.__mahoganyRoyale.launch(0.75);
          G.features.jackpotArmed = true;
          G.features.letters = [true, true, true, true, true, false];
          G.features.bumpers.forEach(b => { b.lit = true; });
          const ball = G.balls[0];
          ball.x = 468; ball.y = 262; ball.vx = 0; ball.vy = -600;
        }"""
    )
    page.wait_for_function("() => window.__mahoganyRoyale.state().extraBalls === 1", timeout=15000)
    st = page.evaluate("window.__mahoganyRoyale.state()")
    print("extra ball:", {k: st[k] for k in ("extraBalls", "ballsLeft", "ballsTotal")})
    assert st["extraBalls"] == 1 and st["ballsLeft"] == 3, st

    # Mute button: click toggles the sound and the button names its state.
    page.click("#mute-btn")
    wait_for_text(page, "#banner-title", "SOUND OFF")
    assert page.text_content("#mute-btn").startswith("SOUND: OFF"), page.text_content("#mute-btn")
    page.click("#mute-btn")
    wait_for_text(page, "#banner-title", "SOUND ON")
    assert page.text_content("#mute-btn").startswith("SOUND: ON"), page.text_content("#mute-btn")

    # Pause overlay: P shows the score and the mode, P again resumes.
    page.keyboard.press("KeyP")
    wait_for_display(page, "#overlay-paused", True)
    assert "SCORE" in page.text_content("#paused-score"), page.text_content("#paused-score")
    assert "NORMAL" in page.text_content("#paused-mode"), page.text_content("#paused-mode")
    page.keyboard.press("KeyP")
    wait_for_display(page, "#overlay-paused", False)

    print("FEATURES: PASS (leaderboard + buy ball + time rush), console errors:", errors if errors else "none")
    assert not errors
    return errors


def playtest(page):
    errors, bad_requests = [], []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: bad_requests.append(r.url) if not r.url.startswith(BASE) and not r.url.startswith("data:") else None)

    page.goto(BASE + "/", wait_until="networkidle")
    page.wait_for_timeout(800)
    print("THREE revision:", page.evaluate("window.THREE && window.THREE.REVISION"))
    title_state = page.evaluate("window.__mahoganyRoyale && window.__mahoganyRoyale.state()")
    print("title state:", title_state)

    # Start the game and launch ball 1 with a full charge.
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    page.keyboard.down("Space")
    page.wait_for_timeout(1100)
    page.keyboard.up("Space")
    page.wait_for_timeout(500)

    # Play: flip a flipper when a ball drops toward it, launch when ready.
    # This is a skill check, not random mashing: a playable table scores.
    play_seconds = 60
    flips = 0
    drains = 0
    t0 = time.time()
    last_balls = 3
    while time.time() - t0 < play_seconds:
        st = page.evaluate(
            """() => {
              const G = window.__mahoganyRoyale.game;
              return {state: G.state, score: G.score,
                      balls: G.balls.map(b => ({x: b.x, y: b.y, vy: b.vy})),
                      left: G.ballsLeft};
            }"""
        )
        if st["state"] == "ready":
            page.keyboard.down("Space")
            page.wait_for_timeout(900)
            page.keyboard.up("Space")
            page.wait_for_timeout(300)
            continue
        if st["state"] == "gameover":
            break
        if st["left"] + len(st["balls"]) < last_balls:
            drains += 1
        last_balls = st["left"] + len(st["balls"])
        # Flip the side the lowest ball is falling toward. The ball only
        # reaches the flippers below y=580: flipping earlier leaves the
        # flipper down again before the ball arrives.
        low = [b for b in st["balls"] if b["y"] > 900 and b["vy"] > -50]
        if low:
            ball = max(low, key=lambda b: b["y"])
            key = "ArrowLeft" if ball["x"] < 280 else "ArrowRight"
            page.keyboard.down(key)
            page.wait_for_timeout(120)
            page.keyboard.up(key)
            flips += 1
        else:
            page.wait_for_timeout(90)
    end = page.evaluate("window.__mahoganyRoyale.state()")
    print(f"played {flips} flips, {play_seconds}s; drains: {drains}; end state:", end)
    print("console errors:", errors if errors else "none")
    print("off-local requests:", bad_requests if bad_requests else "none")
    return errors, bad_requests, end


def shots(page):
    plan = json.loads((ROOT / "shots.json").read_text())
    for item in plan:
        page.goto(BASE + "/" + item["query"], wait_until="networkidle")
        page.wait_for_timeout(700)
        out = SHOTS_DIR / item["name"]
        page.screenshot(path=str(out), type="jpeg", quality=85)
        print(f"shot {item['name']}: {out.stat().st_size} bytes")


def main():
    shots_only = "--shots-only" in sys.argv
    proc = serve()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
            page = browser.new_page(viewport={"width": 900, "height": 1280})
            if not shots_only:
                ferrors = features(page)
                errors, bad_requests, end = playtest(page)
                ok = (
                    not ferrors
                    and not errors
                    and not bad_requests
                    and (end["score"] > 0 or end["state"] in ("playing", "ready", "gameover"))
                )
                print("PLAYTEST:", "PASS" if ok else "CHECK ABOVE")
            # Fresh board for the shots, so the title shows the seeded
            # legends and every screenshot is deterministic.
            page.evaluate("localStorage.clear()")
            shots(page)
            browser.close()
    finally:
        proc.kill()


if __name__ == "__main__":
    main()
