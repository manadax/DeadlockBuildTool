# Build Analyzer: Current State and Roadmap

## What the app has now

The app is a static TypeScript site that uses the community Deadlock API. It can
load hero data and look up a community build by ID, automatically detecting the
hero when possible. The build view includes hero stats and scaling, abilities
and their API properties/upgrades, build items grouped by section, optional
sections, ability upgrade order, icons, hover details, and raw build data.

The build progression workspace currently provides:

- A total-net-worth cap that defaults to the full price of required items plus
  any selected optional purchases, accounting for API-listed component
  discounts. Optional items start disabled; required items can be skipped.
  Purchases follow build order and the simulation stops at the cap; the 600
  starting souls are already included in the net-worth axis.
- A calculated Spirit Power graph. It combines hero boon growth, Spirit
  investment from cumulative Spirit-category purchase costs, and innate flat
  and percentage Spirit modifiers from included items.
- Optional purchases, initially disabled and listed separately below required
  items. They can be dragged into, positioned within, or removed from the
  purchase order; buttons provide a non-drag alternative.
- A purchase timeline with required items in build order and selected optional
  items in the user's chosen position, showing assumed tier costs: T1 800,
  T2 1,600, T3 3,200, and T4 6,400 souls.
- A 12-item inventory limit. When an item is at capacity, later timeline items
  can still be purchased by skipping an item or selecting an item to remove.
  Direct upgrade components from the API are automatically consumed and their
  prices credited against the upgrade cost; a manual slot replacement receives
  no price discount. Items with no API component metadata are not assumed to be
  upgrades.
- Mouse-wheel zoom over both graph axes, panning by dragging, and a reset-zoom
  control.
- Selectable Y-axis options for other combat stats and ability properties, but
  these metrics are still uncalculated and display an explanatory message.
- Ability and property selectors populated from the loaded hero's API data. For
  example, Paradox offers Kinetic Carbine properties such as Min Damage and Max
  Damage.

The Spirit calculation uses this model:

`(boons × Spirit Power per boon + Spirit investment bonus + innate flat item Spirit) × (1 + summed innate percentage item Spirit / 100)`

Active and conditional item effects are excluded. The 600-soul boon threshold
offset is empirically inferred from match data; it is not a published game
rule. Unsupported or incomplete API data is surfaced rather than silently
treated as zero. Focused calculation tests cover boon changes, investment,
item modifiers, optional purchases, budget limits, and invalid budgets.
The calculation follows the [Deadlock API hero stat sheet](https://github.com/deadlock-api/deadlock-api/blob/7d150eef90b3483196c74f40cc080349ee6cae37/website/src/lib/hero-stat-sheet.ts);
the [boon threshold helper](https://github.com/deadlock-api/deadlock-api/blob/7d150eef90b3483196c74f40cc080349ee6cae37/website/src/lib/boons.ts)
documents the match-data basis for the starting-soul offset.

## What we plan to add

1. **Broader stat calculations.** Add weapon stats, health, resistances,
   movement speed, and derived EHP only after their game formulas and item
   modifier handling are verified.
2. **Ability-specific progression.** Plot properties of a selected ability as
   they change with relevant stats and ability upgrades. For example, show
   Paradox's Kinetic Carbine damage over net worth, including min/max damage
   and applicable upgrade progression.
3. **More configurable purchase paths.** Improve selection for build sections
   that represent mutually exclusive choices and preserve the build's default
   left-to-right path while allowing flexible purchase reordering.
4. **Per-purchase impact.** Show how each item changes the selected stat and
   other relevant values, with clear deltas from the previous step.
5. **Verification.** Compare calculated values against verified game data or
   in-game values. Clearly label assumptions and avoid presenting unverified
   formulas as fact.

## Rules to verify before calculating

- Whether the 600-soul boon threshold offset remains correct across patches and
  game modes; current API-site logic adds this offset based on match snapshots.
- How ability-order currency changes map to ability upgrades and when those
  upgrades occur relative to item purchases.
- How item and hero modifiers stack, including percentage modifiers, rounding,
  and ability-specific scaling.
- How to calculate Bullet EHP and Spirit EHP from health and resistance.
- Which optional build sections represent mutually exclusive choices versus
  independent optional purchases.
- Whether item tier costs are fixed for the supported game mode and patch.

The user-provided tier prices are the current planning assumption. API fields
such as ability properties, scaling data, and upgrade entries should be treated
as source data; their gameplay formulas still need to be verified before they
drive calculated graph values.
