const MAX_BALANCE = Number.MAX_SAFE_INTEGER;
const MAX_CAMPAIGN_CREDITS = 1_000_000;
const MAX_LEDGER_ROWS = 500;

const nonNegativeInteger = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isSafeInteger(number) ? Math.max(0, number) : fallback;
};

function normalizedLedger(entries) {
  return (Array.isArray(entries) ? entries : []).slice(0, MAX_LEDGER_ROWS).map((entry) => {
    const kind = ['opening', 'earned', 'allocation'].includes(entry?.kind) ? entry.kind : 'earned';
    const amount = Number(entry?.amount);
    const balanceAfter = Number(entry?.balanceAfter);
    return {
      id: String(entry?.id || `tx_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`),
      kind,
      amount: Number.isSafeInteger(amount) ? amount : 0,
      balanceAfter: Number.isSafeInteger(balanceAfter) ? Math.max(0, balanceAfter) : null,
      createdAt: typeof entry?.createdAt === 'string' ? entry.createdAt : new Date().toISOString(),
      sourceType: typeof entry?.sourceType === 'string' ? entry.sourceType : null,
      siteId: typeof entry?.siteId === 'string' ? entry.siteId : null,
      siteName: typeof entry?.siteName === 'string' ? entry.siteName : null,
      campaignId: typeof entry?.campaignId === 'string' ? entry.campaignId : null,
      campaignTitle: typeof entry?.campaignTitle === 'string' ? entry.campaignTitle : null,
    };
  });
}

function legacySnapshot(legacyWallet, sites) {
  if (legacyWallet && typeof legacyWallet === 'object') {
    const balance = nonNegativeInteger(legacyWallet.balance);
    const ledger = normalizedLedger(legacyWallet.ledger);
    if (balance > 0 && ledger.length === 0) {
      ledger.push({
        id: `tx_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`,
        kind: 'opening', amount: balance, balanceAfter: balance,
        createdAt: new Date().toISOString(), sourceType: 'opening',
        siteId: null, siteName: null, campaignId: null, campaignTitle: null,
      });
    }
    return { balance, ledger };
  }
  const balance = Math.min(MAX_BALANCE, (Array.isArray(sites) ? sites : []).reduce((sum, site) => {
    return Math.min(MAX_BALANCE, sum + nonNegativeInteger(site?.exchangeCredits));
  }, 0));
  const ledger = balance ? [{
    id: `tx_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`,
    kind: 'opening', amount: balance, balanceAfter: balance,
    createdAt: new Date().toISOString(), sourceType: 'opening',
    siteId: null, siteName: null, campaignId: null, campaignTitle: null,
  }] : [];
  return { balance, ledger };
}

export async function ensureWalletAccount(env, login, readLegacy) {
  if (!env.POINTS_DB) throw new Error('D1 binding POINTS_DB is missing');
  const current = await env.POINTS_DB.prepare(
    'SELECT legacy_imported FROM wallet_accounts WHERE login = ?'
  ).bind(login).first();
  if (current && Number(current.legacy_imported) === 1) return;

  const legacyData = await readLegacy();
  const snapshot = legacySnapshot(legacyData?.wallet, legacyData?.sites);
  const migrationJson = JSON.stringify(snapshot.ledger);
  const now = new Date().toISOString();
  await env.POINTS_DB.batch([
    env.POINTS_DB.prepare(`
      INSERT OR IGNORE INTO wallet_accounts (login, balance, legacy_imported, updated_at)
      VALUES (?, ?, 0, ?)
    `).bind(login, snapshot.balance, now),
    env.POINTS_DB.prepare(`
      INSERT OR IGNORE INTO wallet_ledger (
        id, login, kind, amount, balance_after, created_at, source_type,
        site_id, site_name, campaign_id, campaign_title, event_key, applied
      )
      SELECT
        json_extract(item.value, '$.id'), ?,
        CASE WHEN json_extract(item.value, '$.kind') IN ('opening', 'earned', 'allocation')
          THEN json_extract(item.value, '$.kind') ELSE 'earned' END,
        CAST(COALESCE(json_extract(item.value, '$.amount'), 0) AS INTEGER),
        CASE WHEN json_type(item.value, '$.balanceAfter') IN ('integer', 'real')
          THEN CAST(json_extract(item.value, '$.balanceAfter') AS INTEGER) ELSE NULL END,
        COALESCE(json_extract(item.value, '$.createdAt'), ?),
        json_extract(item.value, '$.sourceType'), json_extract(item.value, '$.siteId'),
        json_extract(item.value, '$.siteName'), json_extract(item.value, '$.campaignId'),
        json_extract(item.value, '$.campaignTitle'), NULL, 0
      FROM json_each(?) AS item
      WHERE (SELECT legacy_imported FROM wallet_accounts WHERE login = ?) = 0
    `).bind(login, now, migrationJson, login),
    env.POINTS_DB.prepare(`
      UPDATE wallet_accounts SET legacy_imported = 1 WHERE login = ? AND legacy_imported = 0
    `).bind(login),
  ]);
}

export async function readWallet(env, login, readLegacy) {
  await ensureWalletAccount(env, login, readLegacy);
  const account = await env.POINTS_DB.prepare(
    'SELECT balance FROM wallet_accounts WHERE login = ?'
  ).bind(login).first();
  const result = await env.POINTS_DB.prepare(`
    SELECT id, kind, amount, balance_after, created_at, source_type,
      site_id, site_name, campaign_id, campaign_title
    FROM wallet_ledger WHERE login = ?
    ORDER BY created_at DESC, rowid DESC LIMIT ?
  `).bind(login, MAX_LEDGER_ROWS).all();
  const ledger = (result.results || []).map((row) => ({
    id: row.id,
    kind: row.kind,
    amount: Number(row.amount) || 0,
    balanceAfter: row.balance_after == null ? null : Number(row.balance_after),
    createdAt: row.created_at,
    sourceType: row.source_type || null,
    siteId: row.site_id || null,
    siteName: row.site_name || null,
    campaignId: row.campaign_id || null,
    campaignTitle: row.campaign_title || null,
  }));
  return { balance: Number(account?.balance) || 0, ledger };
}

export async function seedCampaignBalance(env, campaign) {
  if (!campaign?.id || !campaign?.owner) return;
  await env.POINTS_DB.prepare(`
    INSERT OR IGNORE INTO campaign_balances (campaign_id, owner, credits, status, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).bind(
    campaign.id,
    campaign.owner,
    Math.min(MAX_CAMPAIGN_CREDITS, nonNegativeInteger(campaign.credits)),
    String(campaign.status || 'active'),
    new Date().toISOString(),
  ).run();
}

export async function readCampaignBalance(env, campaignId) {
  const row = await env.POINTS_DB.prepare(
    'SELECT credits FROM campaign_balances WHERE campaign_id = ?'
  ).bind(campaignId).first();
  return row ? Number(row.credits) : null;
}

export async function campaignBalanceMap(env, campaignIds) {
  const ids = [...new Set((campaignIds || []).filter((id) => typeof id === 'string' && id))];
  if (!ids.length) return new Map();
  const result = await env.POINTS_DB.prepare(`
    SELECT campaign_id, credits FROM campaign_balances
    WHERE campaign_id IN (SELECT value FROM json_each(?))
  `).bind(JSON.stringify(ids)).all();
  return new Map((result.results || []).map((row) => [row.campaign_id, Number(row.credits)]));
}

export async function allocateWallet(env, { login, campaign, amount, requestId, readLegacy }) {
  const wallet = await readWallet(env, login, readLegacy);
  await seedCampaignBalance(env, campaign);
  const eventKey = typeof requestId === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(requestId)
    ? requestId : null;
  await env.POINTS_DB.prepare(`
    INSERT OR IGNORE INTO wallet_ledger (
      id, login, kind, amount, balance_after, created_at, source_type,
      site_id, site_name, campaign_id, campaign_title, event_key, applied
    ) VALUES (?, ?, 'allocation', ?, NULL, ?, 'allocation', NULL, NULL, ?, ?, ?, 1)
  `).bind(
    `tx_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`,
    login,
    -amount,
    new Date().toISOString(),
    campaign.id,
    campaign.title || 'کمپین',
    eventKey,
  ).run();
  return {
    wallet: await readWallet(env, login, readLegacy),
    campaignCredits: await readCampaignBalance(env, campaign.id),
  };
}

export async function applyAdminCampaignCredits(env, campaign, amount) {
  await seedCampaignBalance(env, campaign);
  const now = new Date().toISOString();
  const updated = await env.POINTS_DB.prepare(`
    UPDATE campaign_balances
    SET credits = MIN(1000000, MAX(0, credits + ?)), status = ?, updated_at = ?
    WHERE campaign_id = ? AND owner = ?
  `).bind(amount, String(campaign.status || 'active'), now, campaign.id, campaign.owner).run();
  if (!Number(updated?.meta?.changes)) throw new Error('CAMPAIGN_UNAVAILABLE');
  return readCampaignBalance(env, campaign.id);
}

export async function recordPointEvent(env, {
  login, legacyRead, eventKey, ledgerId, eventType, reward,
  siteId, siteName, campaign,
}) {
  await ensureWalletAccount(env, login, legacyRead);
  const statements = [];
  if (campaign?.id && campaign?.owner) {
    statements.push(env.POINTS_DB.prepare(`
      INSERT OR IGNORE INTO campaign_balances (campaign_id, owner, credits, status, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      campaign.id,
      campaign.owner,
      Math.min(MAX_CAMPAIGN_CREDITS, nonNegativeInteger(campaign.credits)),
      String(campaign.status || 'active'),
      new Date().toISOString(),
    ));
  }
  const cutoff = new Date(Date.now() - 2 * 86400_000).toISOString();
  statements.push(env.POINTS_DB.prepare('DELETE FROM track_events WHERE created_at < ?').bind(cutoff));
  statements.push(env.POINTS_DB.prepare(`
    INSERT OR IGNORE INTO track_events (
      event_key, ledger_id, site_owner, event_type, reward, site_id,
      site_name, campaign_id, campaign_title, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    eventKey,
    ledgerId,
    login,
    eventType,
    nonNegativeInteger(reward),
    siteId,
    siteName || siteId,
    campaign?.id || null,
    campaign?.title || null,
    new Date().toISOString(),
  ));
  const results = await env.POINTS_DB.batch(statements);
  const inserted = Number(results.at(-1)?.meta?.changes) > 0;
  return {
    inserted,
    wallet: inserted && Number(reward) > 0 ? await readWallet(env, login, legacyRead) : null,
    campaignCredits: campaign?.id ? await readCampaignBalance(env, campaign.id) : null,
  };
}

export async function overlayCampaignBalances(env, campaigns) {
  const rows = Array.isArray(campaigns) ? campaigns : [];
  const balances = await campaignBalanceMap(env, rows.map((campaign) => campaign.id));
  return rows.map((campaign) => balances.has(campaign.id)
    ? { ...campaign, credits: balances.get(campaign.id) }
    : campaign);
}
