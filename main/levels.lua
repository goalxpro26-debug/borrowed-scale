-- Borrowed Scale: level definitions.
-- 12 nights at a small Highland airstrip + endless night-shift mode.
-- Mission types: "target" (hit the target), "weighs" (hit the target
-- with N or fewer weighs), "nowrong" (no wrong LOAD submit), "time"
-- (finish with at least T seconds of the deadline left). Stars by score.
-- Fields: bags (count), lo/hi (weight range kg), sol (bags in the
-- solution), sealed (bags needing two weighs), holds (1 or 2), time
-- (deadline seconds), mission, stars.
local M = {}

M.NAMES = {
  "Dawn Runway", "Night Mail", "Foggy Strip", "Croft Cargo",
  "Lochside Load", "Glen Freight", "Heather Haul", "Storm Cargo",
  "Twin Holds", "Midnight Split", "Double Dawn", "Last Flight",
}

-- L1 is deliberately easy: 5 bags, light weights, a 2-bag target and a
-- generous 90 second deadline, so the weigh-then-load loop is learned
-- before the deadlines tighten.
local DEFS = {
  { bags = 5, lo = 2, hi = 9,  sol = 2, sealed = 0, holds = 1, time = 90,
    mission = { type = "target", target = 0, text = "Hit the target weight" },
    stars = { 500, 800, 1100 } },
  { bags = 6, lo = 3, hi = 12, sol = 3, sealed = 0, holds = 1, time = 100,
    mission = { type = "target", target = 0, text = "Hit the target weight" },
    stars = { 600, 900, 1200 } },
  { bags = 6, lo = 3, hi = 12, sol = 3, sealed = 0, holds = 1, time = 100,
    mission = { type = "weighs", target = 5, text = "Hit the target in 5 weighs or fewer" },
    stars = { 650, 950, 1250 } },
  { bags = 7, lo = 4, hi = 14, sol = 3, sealed = 0, holds = 1, time = 110,
    mission = { type = "nowrong", target = 0, text = "Hit the target with no wrong load" },
    stars = { 700, 1000, 1300 } },
  { bags = 7, lo = 5, hi = 20, sol = 3, sealed = 0, holds = 1, time = 110,
    mission = { type = "target", target = 0, text = "Hit the target weight" },
    stars = { 750, 1050, 1400 } },
  { bags = 8, lo = 5, hi = 20, sol = 4, sealed = 0, holds = 1, time = 120,
    mission = { type = "weighs", target = 6, text = "Hit the target in 6 weighs or fewer" },
    stars = { 800, 1100, 1450 } },
  { bags = 8, lo = 8, hi = 25, sol = 3, sealed = 2, holds = 1, time = 120,
    mission = { type = "target", target = 0, text = "Hit the target weight" },
    stars = { 850, 1150, 1500 } },
  { bags = 8, lo = 8, hi = 25, sol = 4, sealed = 3, holds = 1, time = 130,
    mission = { type = "nowrong", target = 0, text = "Hit the target with no wrong load" },
    stars = { 900, 1200, 1550 } },
  { bags = 8, lo = 5, hi = 18, sol = 2, sol2 = 2, sealed = 0, holds = 2, time = 150,
    mission = { type = "target", target = 0, text = "Fill BOTH holds to their targets" },
    stars = { 900, 1250, 1600 } },
  { bags = 9, lo = 5, hi = 20, sol = 2, sol2 = 3, sealed = 2, holds = 2, time = 160,
    mission = { type = "weighs", target = 8, text = "Fill both holds in 8 weighs or fewer" },
    stars = { 950, 1300, 1650 } },
  { bags = 9, lo = 6, hi = 22, sol = 3, sol2 = 3, sealed = 0, holds = 2, time = 170,
    mission = { type = "nowrong", target = 0, text = "Fill both holds with no wrong load" },
    stars = { 1000, 1350, 1700 } },
  { bags = 10, lo = 6, hi = 24, sol = 3, sol2 = 3, sealed = 3, holds = 2, time = 180,
    mission = { type = "time", target = 30, text = "Hit both targets with 30s to spare" },
    stars = { 1050, 1400, 1800 } },
}

function M.get(n)
  local d = DEFS[n]
  local out = {}
  for k, v in pairs(d) do out[k] = v end
  out.name = M.NAMES[n]
  out.number = n
  out.seed = n * 7919 + 13
  return out
end

M.LEVELS = {}
for i = 1, 12 do M.LEVELS[i] = M.get(i) end

-- Endless night shift: targets keep coming, one deadline each, streak
-- scoring, 3 wrong loads end the run, best score saved.
M.ENDLESS = {
  name = "Endless Night Shift", number = 1, bags = 6, lo = 3, hi = 15,
  sol = 3, sealed = 0, holds = 1, time = 75, seed = 7919 + 13,
  mission = { type = "endless", target = 0,
    text = "Hit target after target - 3 wrong loads end the shift" },
  stars = { 0, 0, 0 },
}

return M
