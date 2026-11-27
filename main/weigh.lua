-- Borrowed Scale: pure weigh-to-reveal model. No GUI, no Defold APIs -
-- the autoplay bot and the GUI both drive through this module.
--
-- Each level shows a target weight (kg) and a row of unlabelled bags.
-- Tap a bag to put it on the borrowed scale: the scale reveals its exact
-- weight, but weighing costs a few seconds of the departure deadline.
-- Tap weighed bags to load them into the plane hold; the hold shows the
-- running total. Press LOAD when the total exactly equals the target.
-- Overshoot: unload a bag back off the hold. A wrong LOAD submit costs
-- time and counts against you. Levels 9-12 add a second hold: split the
-- load across two holds, each with its own target. Some later bags are
-- SEALED: the first weigh only loosens the seal, the second reveals the
-- weight and frees the bag for loading.
local M = {}

M.WEIGH_COST = 3   -- seconds of deadline per weigh
M.WRONG_COST = 5   -- seconds lost on a wrong LOAD submit
M.MAX_WRONG_ENDLESS = 3
M.ENDLESS_TIME = 75 -- seconds per target in endless mode

-- Build the bags for a level def. Deterministic per level (fixed seed),
-- so a level always deals the same bags: the target is the sum of a
-- random subset of the bags, so every level is always solvable.
local function deal_bags(def, seed)
  math.randomseed(seed)
  local n = def.bags
  local weights = {}
  for i = 1, n do
    weights[i] = def.lo + math.random(0, def.hi - def.lo)
  end
  -- Pick the solution subset(s): disjoint index sets whose weights sum
  -- to the target(s).
  local idx = {}
  for i = 1, n do idx[i] = i end
  for i = n, 2, -1 do
    local j = math.random(1, i)
    idx[i], idx[j] = idx[j], idx[i]
  end
  local sol1 = {}
  for k = 1, def.sol do sol1[#sol1 + 1] = idx[k] end
  local target1 = 0
  for _, i in ipairs(sol1) do target1 = target1 + weights[i] end
  local target2 = nil
  local sol2 = nil
  if def.holds == 2 then
    sol2 = {}
    for k = 1, def.sol2 or def.sol do
      sol2[#sol2 + 1] = idx[def.sol + k] end
    target2 = 0
    for _, i in ipairs(sol2) do target2 = target2 + weights[i] end
  end
  -- Sealed bags: need two weighs before they can be loaded. Prefer
  -- sealing bags outside the solution so the level never needs a
  -- double-weigh on a solution bag... actually sealing solution bags is
  -- fine too (the bot weighs twice); seal the last indices instead so
  -- the first levels of a type stay gentle.
  local sealed = {}
  local nsealed = def.sealed or 0
  for k = 1, nsealed do
    local i = idx[n - k + 1]
    sealed[i] = true
  end
  local bags = {}
  for i = 1, n do
    bags[i] = {
      weight = weights[i], sealed = sealed[i] or false,
      weighed = 0, -- 0 unweighed, 1 seal loosened / first weigh, 2 revealed
      loaded = 0,  -- 0 row, 1 hold A, 2 hold B
    }
  end
  return bags, target1, target2
end

function M.new(def, endless)
  local seed = def.seed or (def.number or 1) * 7919 + 13
  local bags, t1, t2 = deal_bags(def, seed)
  return {
    def = def, endless = endless or false,
    bags = bags, target1 = t1, target2 = t2,
    total1 = 0, total2 = 0, active_hold = 1,
    time_left = endless and M.ENDLESS_TIME or (def.time or 90),
    elapsed = 0, weighs = 0, wrong = 0, streak = 0,
    score = 0, selected = 0,
    over = false, won = false, reason = nil,
    level = def.number or 1,
  }
end

-- Deal a fresh endless target: same bag count, harder weights as the
-- streak grows.
function M.next_endless_target(s)
  local def = s.def
  local d = {
    bags = def.bags, lo = def.lo, hi = def.hi,
    sol = def.sol, holds = 1, sealed = 0,
    number = s.level, seed = (s.level * 7919 + 13) + s.streak * 101,
  }
  local bags, t1 = deal_bags(d, d.seed)
  s.bags = bags
  s.target1 = t1
  s.target2 = nil
  s.total1 = 0
  s.total2 = 0
  s.active_hold = 1
  s.time_left = M.ENDLESS_TIME
  s.selected = 0
  s.over = false
  s.won = false
  s.reason = nil
end

function M.revealed_count(s)
  local c = 0
  for _, b in ipairs(s.bags) do
    if b.weighed >= 2 or (b.weighed >= 1 and not b.sealed) then c = c + 1 end
  end
  return c
end

function M.loaded_count(s)
  local c = 0
  for _, b in ipairs(s.bags) do
    if b.loaded ~= 0 then c = c + 1 end
  end
  return c
end

-- Put bag i on the scale. Costs WEIGH_COST seconds. Returns an event
-- table, or nil if the bag cannot be weighed.
function M.weigh(s, i)
  local b = s.bags[i]
  if not b or s.over then return nil end
  if b.loaded ~= 0 then return nil end
  if b.sealed then
    if b.weighed >= 2 then return nil end
    b.weighed = b.weighed + 1
  else
    if b.weighed >= 1 then return nil end
    b.weighed = 1
  end
  s.weighs = s.weighs + 1
  s.time_left = s.time_left - M.WEIGH_COST
  return { type = "weighed", bag = i, weight = b.weight,
           revealed = (b.weighed >= 2 or not b.sealed) }
end

-- Load a revealed bag into the active hold, or unload it if loaded.
function M.toggle_load(s, i)
  local b = s.bags[i]
  if not b or s.over then return nil end
  if b.loaded ~= 0 then
    local h = b.loaded
    b.loaded = 0
    if h == 1 then s.total1 = s.total1 - b.weight
    else s.total2 = s.total2 - b.weight end
    return { type = "unloaded", bag = i, hold = h }
  end
  if b.weighed < 1 then return nil end
  if b.sealed and b.weighed < 2 then return nil end
  local h = s.active_hold
  if s.def.holds ~= 2 then h = 1 end
  b.loaded = h
  if h == 1 then s.total1 = s.total1 + b.weight
  else s.total2 = s.total2 + b.weight end
  return { type = "loaded", bag = i, hold = h }
end

function M.set_active_hold(s, h)
  if s.def.holds == 2 and (h == 1 or h == 2) then
    s.active_hold = h
    return true
  end
  return false
end

-- Press LOAD: the hold total(s) must exactly equal the target(s).
function M.submit(s)
  if s.over then return nil end
  local ok = s.total1 == s.target1
  if s.def.holds == 2 then ok = ok and s.total2 == (s.target2 or 0) end
  if ok then
    local bonus = 500 + math.max(0, math.floor(s.time_left)) * 10
      - s.weighs * 15 - s.wrong * 100
    if bonus < 100 then bonus = 100 end
    s.score = s.score + bonus
    s.streak = s.streak + 1
    if s.endless then
      return { type = "target_hit", bonus = bonus }
    end
    s.over = true
    s.won = true
    return { type = "win", bonus = bonus }
  end
  s.wrong = s.wrong + 1
  s.time_left = s.time_left - M.WRONG_COST
  if s.endless and s.wrong >= M.MAX_WRONG_ENDLESS then
    s.over = true
    s.won = false
    s.reason = "Three wrong loads - the flight left without you!"
    return { type = "lose", reason = s.reason }
  end
  return { type = "wrong" }
end

function M.update(s, dt)
  if s.over then return nil end
  s.elapsed = s.elapsed + dt
  s.time_left = s.time_left - dt
  if s.time_left <= 0 then
    s.time_left = 0
    s.over = true
    s.won = false
    s.reason = "Out of time - the plane left at dawn!"
    return { type = "lose", reason = s.reason }
  end
  return nil
end

-- Subset-sum solver for the bot: find revealed, unloaded bags whose
-- weights sum exactly to target. Returns a list of bag indices or nil.
function M.solve(s, target, exclude)
  local cand = {}
  for i, b in ipairs(s.bags) do
    if b.loaded == 0 and b.weighed >= 1 and (not b.sealed or b.weighed >= 2)
        and not (exclude and exclude[i]) then
      cand[#cand + 1] = i
    end
  end
  local n = #cand
  local chosen = {}
  local function dfs(k, sum)
    if sum == target then return true end
    if k > n or sum > target then return false end
    chosen[#chosen + 1] = cand[k]
    if dfs(k + 1, sum + s.bags[cand[k]].weight) then return true end
    chosen[#chosen] = nil
    if dfs(k + 1, sum) then return true end
    return false
  end
  if dfs(1, 0) then return chosen end
  return nil
end

-- Joint solver for two holds: disjoint assignments summing to both
-- targets. Returns {h1 = {...}, h2 = {...}} or nil.
function M.solve_two(s, t1, t2)
  local cand = {}
  for i, b in ipairs(s.bags) do
    if b.loaded == 0 and b.weighed >= 1 and (not b.sealed or b.weighed >= 2) then
      cand[#cand + 1] = i
    end
  end
  local n = #cand
  local a1, a2 = {}, {}
  local function dfs(k, s1, s2)
    if s1 == t1 and s2 == t2 then return true end
    if k > n or s1 > t1 or s2 > t2 then return false end
    local w = s.bags[cand[k]].weight
    a1[#a1 + 1] = cand[k]
    if dfs(k + 1, s1 + w, s2) then return true end
    a1[#a1] = nil
    a2[#a2 + 1] = cand[k]
    if dfs(k + 1, s1, s2 + w) then return true end
    a2[#a2] = nil
    if dfs(k + 1, s1, s2) then return true end
    return false
  end
  if dfs(1, 0, 0) then return { h1 = a1, h2 = a2 } end
  return nil
end

return M
