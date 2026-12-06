// Token Radar dashboard, radar-4: render the board, the live set, the methodology and the detail view.
//
// The page takes window.RADAR (data.js) and renders it. It also checks the data it renders: the
// self-check strip recomputes every row's value from its own components and verifies the board is
// sorted, the watchlist is covered and the farm counts match. The farm plan shown in the detail
// view is generated here from the same rules as the model (category, chains, TVL, age), so the
// plan the page shows is the plan board.json carries.

/** The dashboard's dataset, written by data.js. */
const RADAR = window.RADAR;

/** A dollar amount as a short string: $640.1M, $92.6M, $38,053. */
function dollars(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

/** A percent with one decimal, signed. */
function pct(n) {
  if (n === null || n === undefined) return '—';
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
}

/** A whole number with thousands separators. */
function num(n) {
  if (n === null || n === undefined) return '—';
  return Math.round(n).toLocaleString('en-US');
}

/** An age in days as a short string: 214d, or — when unknown. */
function ageText(days) {
  if (days === null || days === undefined) return '—';
  return `${days}d`;
}

/** A category, or the neutral label when the snapshot names none. */
function categoryText(c) {
  return c === null || c === undefined || c === '' ? 'Other' : c;
}

/** A chain list as a short string, at most two chains named. */
function chainsText(chains) {
  if (!chains || chains.length === 0) return '—';
  if (chains.length <= 2) return chains.join(', ');
  return `${chains[0]}, ${chains[1]} +${chains.length - 2}`;
}

/** Escape text for HTML. */
function esc(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** A verdict as a pill: farm, thin or skip. */
function verdictPill(v) {
  return `<span class="pill pill-${v}">${v}</span>`;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(row) {
  return row.chains && row.chains.length > 0 ? row.chains[0] : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(row) {
  if (row.tvl_usd >= 5_000_000_000) return 250;
  if (row.tvl_usd >= 1_000_000_000) return 150;
  if (row.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age) {
  if (age === null || age === undefined) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(row, capital, chain) {
  const c = (row.category || '').toLowerCase();
  const name = row.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A farm step as one string: its action, then its cost and time. */
function stepText(step) {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** A protocol's farm plan: six steps, each an action with a cost and a time. */
function farmSteps(row) {
  const chain = chainOf(row);
  const capital = capitalFor(row);
  const hold = holdDaysFor(row.age_days);
  const action = actionFor(row, capital, chain);
  return [
    { text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`, cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: action, cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, time: '15 minutes to set up' },
    { text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`, cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
    { text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`, cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`, cost: 'nothing but the log', time: '5 minutes' },
  ].map(stepText);
}

/** Recompute one row's implied value from its own components. */
function recompute(row) {
  return row.tvl_usd * row.category_multiple * row.growth_multiplier * row.maturity_multiplier * row.odds;
}

/** The self-check: verify the board the page renders, and return the checks with their results. */
function selfCheck(data) {
  const checks = [];
  const rows = data.rows;
  checks.push({
    name: `Board: ${rows.length} rows`,
    pass: rows.length === data.board_size && rows.length >= 100 && rows.length <= 4000,
    detail: `${rows.length} rows, ${data.watchlist_size} watchlist, ${data.early_size} early`,
  });
  const watchlist = new Set(data.watchlist || []);
  const covered = [...watchlist].filter((s) => rows.some((r) => r.slug === s)).length;
  checks.push({
    name: `Watchlist: ${covered}/${data.watchlist_size}`,
    pass: covered === data.watchlist_size,
    detail: watchlist.size === 0 ? 'watchlist not listed in data.js' : `${covered} of ${data.watchlist_size} watchlist slugs on the board`,
  });
  let sorted = true;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) { sorted = false; break; }
  }
  checks.push({ name: 'Order: sorted by implied value', pass: sorted, detail: sorted ? 'rank 1 is the highest value' : 'a row outranks the one above it' });
  let valuesMatch = true;
  let worst = 0;
  for (const r of rows) {
    const recomputed = recompute(r);
    const rel = Math.abs(recomputed - r.implied_value_usd) / Math.max(1, r.implied_value_usd);
    if (rel > worst) worst = rel;
    if (rel > 0.001) { valuesMatch = false; break; }
  }
  checks.push({
    name: 'Values: recomputed from the components',
    pass: valuesMatch,
    detail: `worst relative error ${(worst * 100).toFixed(3)}% (tolerance 0.1%)`,
  });
  const counts = { farm: 0, thin: 0, skip: 0 };
  for (const r of rows) counts[r.farm_verdict]++;
  const countsMatch = counts.farm === data.farm_counts.farm && counts.thin === data.farm_counts.thin && counts.skip === data.farm_counts.skip;
  checks.push({
    name: `Verdicts: farm ${counts.farm} / thin ${counts.thin} / skip ${counts.skip}`,
    pass: countsMatch,
    detail: countsMatch ? 'the counts in the table match the model' : 'the counts in the table do not match the model',
  });
  const oddsOk = rows.every((r) => r.odds >= 0 && r.odds <= 1);
  checks.push({ name: 'Odds: every row between 0 and 1', pass: oddsOk, detail: oddsOk ? 'all odds are probabilities' : 'an odds value is out of range' });
  const multOk = rows.every((r) => r.category_multiple >= 0.02 && r.category_multiple <= 3.0);
  checks.push({ name: 'Multiples: every row within [0.02, 3.00]', pass: multOk, detail: multOk ? 'all multiples are inside the bounds' : 'a multiple is out of bounds' });
  return checks;
}

/** Render the page. */
function render() {
  const data = RADAR;
  if (!data) return;
  document.getElementById('model-version').textContent = data.model_version;
  document.getElementById('model-version-foot').textContent = data.model_version;
  document.getElementById('as-of').textContent = data.as_of;
  document.getElementById('source').textContent = data.source;
  document.getElementById('floor').textContent = dollars(data.floor_usd);

  const top = data.rows[0];
  document.getElementById('headline').textContent =
    `${data.board_size} pre-token protocols ranked by the implied value of their launch — ` +
    `from ${top ? top.name : '—'} at ${top ? dollars(top.implied_value_usd) : '—'} down to ` +
    `${data.rows.length ? dollars(data.rows[data.rows.length - 1].implied_value_usd) : '—'}.`;
  document.getElementById('summary').textContent =
    `The board covers all ${data.watchlist_size} watchlist protocols and ${data.early_size} early rows the watchlist never named — ` +
    `${data.board_size} rows in all, ranked by TVL × category multiple × growth × maturity × odds of a token. ` +
    `${data.farm_counts.farm} rows are worth farming, ${data.farm_counts.thin} are thin, ${data.farm_counts.skip} are a skip.`;
  document.getElementById('chips').innerHTML = [
    `<li><strong>${data.board_size}</strong> rows</li>`,
    `<li><strong>${data.watchlist_size}</strong> watchlist</li>`,
    `<li><strong>${data.early_size}</strong> early</li>`,
    `<li><strong>${data.live_size}</strong> already live</li>`,
    `<li><strong>${data.farm_counts.farm}</strong> farm</li>`,
  ].join('');

  const checks = selfCheck(data);
  document.getElementById('self-check').innerHTML = checks
    .map((c) => `<li class="${c.pass ? 'ok' : 'bad'}"><span class="mark">${c.pass ? '✓' : '✗'}</span><span><strong>${esc(c.name)}</strong><br>${esc(c.detail)}</span></li>`)
    .join('');

  document.getElementById('board-count').textContent = String(data.board_size);
  document.getElementById('board-body').innerHTML = data.rows
    .map((r) => `<tr data-slug="${esc(r.slug)}" tabindex="0">
      <td class="num">${r.rank}</td>
      <td class="name">${esc(r.name)}</td>
      <td>${esc(categoryText(r.category))}</td>
      <td>${esc(chainsText(r.chains))}</td>
      <td class="num">${dollars(r.tvl_usd)}</td>
      <td class="num">${pct(r.change_7d)}</td>
      <td class="num">${ageText(r.age_days)}</td>
      <td class="num">${(r.odds * 100).toFixed(1)}%</td>
      <td class="num strong">${dollars(r.implied_value_usd)}</td>
      <td>${verdictPill(r.farm_verdict)}</td>
    </tr>`)
    .join('');
  document.querySelectorAll('#board-body tr').forEach((tr) => {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(tr.dataset.slug); } });
  });

  document.getElementById('live-body').innerHTML = data.live
    .map((r) => `<tr>
      <td class="name">${esc(r.name)}</td>
      <td>${esc(categoryText(r.category))}</td>
      <td>${esc(chainsText(r.chains))}</td>
      <td class="num">${dollars(r.tvl_usd)}</td>
      <td class="num">${pct(r.change_7d)}</td>
      <td class="num strong">${r.mcap_usd === null ? '—' : dollars(r.mcap_usd)}</td>
    </tr>`)
    .join('');

  const m = data.model;
  document.getElementById('methodology').innerHTML = `
    <p><strong>Value = TVL × category multiple × growth × maturity × odds.</strong> Growth is the 7-day change clamped to [${m.growth_floor}, ${m.growth_cap}]%, weighted ${m.growth_weight}. Maturity is ${m.maturity_floor} + min(age, ${m.maturity_days}) / ${m.maturity_days} × ${m.maturity_range} (unknown age: ${m.unknown_age_days} days). The category multiple is the category's median mcap/TVL over its token-bearing protocols, shrunk toward the global median ${data.global_median_multiple} (k = ${m.shrink_k}) and bounded [${m.multiple_floor}, ${m.multiple_cap}].</p>
    <p><strong>Odds</strong> come from a logistic regression fitted on this snapshot (416 token-bearing vs 342 pre-token; IRLS, ridge 1.0) on log10(TVL), log10(age + 1) and the category token rate (shrunk k = 5 to the global rate ${data.global_token_rate}). Beta [${data.odds_beta.join(', ')}]. Brier score ${data.odds_brier} in-sample, split-half 0.222 / 0.224, leave-one-out 0.217, against a global-rate baseline of ${data.odds_brier_baseline}.</p>
    <p><strong>Farm verdict.</strong> Expected = odds × implied value × ${m.farmer_share} (one farmer's 0.02% share). Cost = $${m.farm_gas_usd} gas + $${m.farm_time_usd} time + capital at ${m.farm_apr * 100}% APR over the hold. Farm when expected &gt; 3 × cost, thin when expected &gt; cost, skip otherwise.</p>
    <p><strong>Revenue is a cross-check, not part of the value.</strong> It failed its held-out tests, so the detail view shows annualized revenue × the category price-to-sales multiple (bounded [${m.ps_floor}, ${m.ps_cap}]) beside the model value — and a revenue of exactly 0 is recorded as missing, never as zero.</p>
    <p><strong>Eligibility.</strong> A protocol is rankable when it is pre-token and it is not an exchange, not a Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking or Restaked BTC product, its name does not end in a version marker, and its name does not carry the whole word wrapped, staked or staking. The whole-word rule matters: "Restaking" as one word is not the word "staking" — that one word is the difference between 197 and 198 rows.</p>`;

  document.getElementById('multiples-body').innerHTML = data.multiples
    .map((t) => `<tr>
      <td>${esc(t.category)}</td>
      <td class="num">${t.n}</td>
      <td class="num">${t.raw_median === null ? '—' : t.raw_median.toFixed(4)}</td>
      <td class="num strong">${t.multiple.toFixed(4)}</td>
    </tr>`)
    .join('');
}

/** Open the detail dialog for one protocol. */
function openDetail(slug) {
  const row = RADAR.rows.find((r) => r.slug === slug);
  if (!row) return;
  const steps = farmSteps(row);
  const recomputed = recompute(row);
  const rev = row.revenue_annualized_usd;
  document.getElementById('detail-title').textContent = `#${row.rank} ${row.name}`;
  document.getElementById('detail-body').innerHTML = `
    <p class="detail-sub">${esc(categoryText(row.category))} · ${esc(chainsText(row.chains))} · ${ageText(row.age_days)} old · listed ${esc(row.listed_at || '—')}</p>
    <h3>The equation</h3>
    <table class="equation">
      <tr><td>TVL</td><td class="num">${dollars(row.tvl_usd)}</td></tr>
      <tr><td>Category multiple (${esc(categoryText(row.category))})</td><td class="num">× ${row.category_multiple.toFixed(4)}</td></tr>
      <tr><td>Growth multiplier (${pct(row.change_7d)} 7d)</td><td class="num">× ${row.growth_multiplier.toFixed(4)}</td></tr>
      <tr><td>Maturity multiplier</td><td class="num">× ${row.maturity_multiplier.toFixed(4)}</td></tr>
      <tr><td>Odds of a token</td><td class="num">× ${(row.odds * 100).toFixed(1)}%</td></tr>
      <tr class="total"><td>Implied value</td><td class="num">${dollars(row.implied_value_usd)}</td></tr>
      <tr><td>Recomputed from the components</td><td class="num">${dollars(recomputed)}</td></tr>
    </table>
    <h3>Farm verdict: ${row.farm_verdict}</h3>
    <p>Expected ${dollars(row.farm_expected_usd)} against a cost of ${dollars(row.farm_cost_usd)} — ${row.farm_verdict === 'farm' ? 'worth farming' : row.farm_verdict === 'thin' ? 'thin: the expected share barely covers the cost' : 'a skip: the expected share does not cover the cost'}.</p>
    <ol class="steps">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <h3>Revenue cross-check</h3>
    <p>${rev === null ? 'No annualized revenue is recorded for this protocol, so there is no cross-check.' : `Annualized revenue ${dollars(rev)} × the category price-to-sales multiple gives a cross-check of ${dollars(row.revenue_crosscheck_usd)}. Revenue is not in the value — it is shown beside it so the reader can see where the model and the revenue disagree.`}</p>`;
  const dlg = document.getElementById('detail');
  if (typeof dlg.showModal === 'function') dlg.showModal();
}

render();
