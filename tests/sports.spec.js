const { test, expect } = require('@playwright/test');

// Exercise the same remembered-preview entry flow as a new visitor.
async function enterNetwork(page) {
  await page.goto('/');
  const gate = page.locator('#rolAccessGate');
  await expect(gate).toBeVisible();
  await gate.getByRole('button', { name: 'ENTER THE NETWORK' }).click();
  await expect(gate).toHaveCount(0);
}


function mockSportsProviders(page) {
  let soccerPrimaryCalls = 0;
  let footballPrimaryCalls = 0;

  const corsHeaders = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, OPTIONS',
    'access-control-allow-headers': 'authorization, apikey, accept, content-type'
  };

  const primaryFailure = async (route, kind) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 200, headers: corsHeaders, body: '' });
      return;
    }
    if (kind === 'soccer') soccerPrimaryCalls++;
    else footballPrimaryCalls++;
    await route.fulfill({
      status: 502,
      headers: corsHeaders,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Simulated upstream provider outage' })
    });
  };

  page.route('**/functions/v1/sports-live-scores**', route => primaryFailure(route, 'soccer'));
  page.route('**/functions/v1/sports-nfl-scores**', route => primaryFailure(route, 'football'));

  page.route('**/apis/site/v2/sports/**/scoreboard**', async route => {
    const path = new URL(route.request().url()).pathname;
    let events = [];
    if (path.includes('/soccer/eng.1/')) {
      events = [{
        id: 'soccer-test-1',
        date: '2026-11-02T20:00:00Z',
        status: { type: { detail: 'Scheduled' } },
        competitions: [{ competitors: [
          { homeAway: 'home', team: { displayName: 'Arsenal' }, score: '2' },
          { homeAway: 'away', team: { displayName: 'Fulham' }, score: '1' }
        ] }]
      }];
    } else if (path.includes('/basketball/nba/')) {
      events = [{
        id: 'nba-live-test',
        name: 'Philadelphia 76ers at Boston Celtics',
        date: '2026-11-02T23:00:00Z',
        status: { type: { detail: 'In Progress', state: 'in' } },
        competitions: [{
          venue: { fullName: 'TD Garden' },
          competitors: [
            { homeAway: 'home', team: { displayName: 'Boston Celtics' }, score: '61', records: [{ summary: '8-2' }] },
            { homeAway: 'away', team: { displayName: 'Philadelphia 76ers' }, score: '58', records: [{ summary: '6-4' }] }
          ]
        }]
      }];
    } else if (path.includes('/football/nfl/')) {
      events = [{
        id: 'nfl-test-1',
        date: '2026-11-03T01:15:00Z',
        status: { type: { detail: 'Scheduled' } },
        competitions: [{ competitors: [
          { homeAway: 'home', team: { displayName: 'Philadelphia Eagles' }, score: '—' },
          { homeAway: 'away', team: { displayName: 'Kansas City Chiefs' }, score: '—' }
        ] }]
      }];
    }
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({ events })
    });
  });

  page.route('**/apis/site/v2/sports/basketball/nba/summary**', async route => {
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: JSON.stringify({
        header: { competitions: [{ venue: { fullName: 'TD Garden' }, competitors: [
          { team: { id: '2', displayName: 'Boston Celtics' }, records: [{ summary: '8-2' }] },
          { team: { displayName: 'Philadelphia 76ers' }, records: [{ summary: '6-4' }] }
        ] }] },
        gameInfo: { venue: { fullName: 'TD Garden' }, attendance: 19156, gameNote: 'Regular season matchup' },
        boxscore: { teams: [
          { team: { displayName: 'Boston Celtics' }, statistics: [{ label: 'Points', displayValue: '61' }, { label: 'Rebounds', displayValue: '24' }] },
          { team: { displayName: 'Philadelphia 76ers' }, statistics: [{ label: 'Points', displayValue: '58' }, { label: 'Rebounds', displayValue: '21' }] }
        ] },
        leaders: [{ team: { displayName: 'Boston Celtics' }, leaders: [{ name: 'points', displayName: 'Points', leaders: [{ athlete: { id: '4065648', displayName: 'Jayson Tatum' }, displayValue: '18' }] }, { name: 'rebounds', leaders: [{ athlete: { id: '999', displayName: 'Example Player' }, displayValue: '0' }] }] }]
      })
    });
  });

  return {
    getSoccerPrimaryCalls: () => soccerPrimaryCalls,
    getFootballPrimaryCalls: () => footballPrimaryCalls
  };
}

test('soccer and football cards actually load their selected mixed score feeds', async ({ page }) => {
  const calls = mockSportsProviders(page);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await enterNetwork(page);
  await expect(page.locator('#message')).toContainText('ESPN public scoreboard');
  await expect(page.locator('#scores-list')).toContainText('Arsenal');
  await expect(page.locator('#scores-list')).toContainText('Fulham');
  expect(calls.getSoccerPrimaryCalls()).toBeGreaterThan(0);

  await page.locator('[data-jump-feed="football"]').click();
  await expect(page.locator('#message')).toContainText('ESPN public scoreboard');
  await expect(page.locator('#scores-list')).toContainText('Philadelphia Eagles');
  await expect(page.locator('#scores-list')).toContainText('Kansas City Chiefs');
  expect(calls.getFootballPrimaryCalls()).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
});

test('embedded Market Lab opens as a standalone scanner view and stays mobile-width', async ({ page }) => {
  mockSportsProviders(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?embed=market-lab');

  await expect(page.locator('html')).toHaveClass(/market-lab-embed/);
  await expect(page.locator('#market-lab-panel')).toHaveJSProperty('open', true);
  await expect(page.locator('#market-sector')).toBeVisible();
  await expect(page.locator('#market-timeframe')).toBeVisible();
  await expect(page.locator('#market-scan-mode')).toBeVisible();
  await expect(page.locator('#market-run-sector')).toBeVisible();
  await expect(page.locator('#market-indicator-details')).toBeAttached();

  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    body: document.body.scrollWidth
  }));
  expect(widths.body).toBeLessThanOrEqual(widths.viewport + 2);
});

test('classroom embed hides the extra navigation without narrowing the sports page', async ({ page }) => {
  mockSportsProviders(page);
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('/?embed=classroom');

  await expect(page.locator('html')).toHaveClass(/classroom-embed/);
  await expect(page.locator('.topbar')).toBeHidden();
  await expect(page.locator('#scores')).toBeVisible();
  await expect(page.locator('#sports')).toBeVisible();
  const size = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    main: document.querySelector('main#top').getBoundingClientRect().width
  }));
  expect(size.main).toBeGreaterThan(size.viewport * 0.94);
});

test('Sports News YouTube resource opens a sports-specific destination', async ({ page }) => {
  mockSportsProviders(page);
  await enterNetwork(page);
  const youtube = page.getByRole('link', { name: /YouTube · Sports Highlights/ });
  await expect(youtube).toHaveAttribute('href', /youtube\.com\/results\?search_query=official\+sports\+highlights/);
});

test('all sport categories offer scoreboard selection and NBA opens real-feed stats/history panel', async ({ page }) => {
  mockSportsProviders(page);
  await enterNetwork(page);
  const options = await page.locator('#sportFeedSelect option').evaluateAll(nodes => nodes.map(node => node.value));
  expect(options).toEqual(['soccer','basketball','football','baseball','hockey','tennis','golf','cricket','f1','mma','rugby','volleyball','handball','afl','more']);
  await page.locator('#sportFeedSelect').selectOption('basketball');
  await expect(page.locator('#message')).toContainText('ESPN public scoreboard');
  await expect(page.locator('#scores-list')).toContainText('Boston Celtics');
  await expect(page.locator('#scores-list')).toContainText('Philadelphia 76ers');
  await expect(page.locator('#scores-list .game')).toHaveClass(/is-live/);
  await expect(page.locator('#scores-list .live-dot')).toBeVisible();
  await expect(page.locator('#scores-list')).toContainText('8-2');
  await expect(page.locator('#scores-list')).toContainText('TD Garden');
  const details = page.locator('#scores-list .game-details').first();
  await expect(details.locator('summary')).toContainText('Stats & Match History');
  await details.locator('summary').click();
  await expect(details).toHaveJSProperty('open', true);
  await expect(details).toContainText('Points');
  await expect(details).toContainText('Rebounds');
  const leaders=details.locator('.player-stat-group').filter({hasText:'Boston Celtics · Player leaders'});
  await expect(leaders).toHaveCount(1);
  await leaders.locator('summary').first().click();
  await expect(leaders.locator('.player-stat-name')).toContainText(['Jayson Tatum','Example Player']);
  await expect(leaders.locator('.player-stat-chip strong')).toContainText(['18','0']);
  await expect(leaders.locator('.player-bio').first()).toHaveAttribute('data-player-id','4065648');
  await expect(leaders.getByText('About player · career & business').first()).toBeVisible();
  await expect(details).not.toContainText('Stat returned');
  await page.route('**/apis/site/v2/sports/basketball/nba/teams/2/roster**', route=>route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify({season:{year:2026},athletes:[{items:[{id:'101',displayName:'Fixture Guard',position:{abbreviation:'G'},jersey:'5',headshot:{href:'https://a.espncdn.com/fixture.png'}},{id:'102',displayName:'Fixture Center',position:{abbreviation:'C'}}]}]})}));
  await page.route('https://a.espncdn.com/fixture.png',route=>route.fulfill({status:404,body:''}));
  const roster=details.locator('details.sports-roster[data-team-id="2"]');
  await expect(roster).toHaveJSProperty('open',false);
  await roster.locator('summary').click();
  await expect(roster.locator('.player-stat-name')).toHaveText(['Fixture Guard','Fixture Center']);
  await expect(roster.locator('.player-identity img')).toHaveAttribute('src','https://a.espncdn.com/fixture.png');
  await roster.getByRole('searchbox',{name:'Find roster player'}).fill('Center');
  await expect(roster.locator('.player-stat-name')).toHaveText(['Fixture Center']);
  await expect(roster.locator('.sports-roster-count')).toHaveText('1 of 1 players');

});

test('Cricket route is attempted and unsupported Handball shows a clear status instead of fake fixtures', async ({ page }) => {
  mockSportsProviders(page);
  await enterNetwork(page);
  const cricketRequest = page.waitForRequest(request => request.url().includes('/cricket/8048/scoreboard'));
  await page.locator('#sportFeedSelect').selectOption('cricket');
  await cricketRequest;
  await expect(page.locator('#scores-list .game')).toHaveCount(0);
  await expect(page.locator('#message')).toContainText('No games returned');
  await page.locator('#sportFeedSelect').selectOption('handball');
  await expect(page.locator('#message')).toContainText('scoreboard feed not connected');
  await expect(page.locator('#scores-list')).toContainText('dependable public scoreboard endpoint');
  await expect(page.locator('#scores-list .game')).toHaveCount(0);
});

test('RTIC Indicator Lab expander is visibly highlighted and its advanced panels are identifiable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?embed=market-lab');
  await expect(page.locator('#market-indicator-details > summary')).toContainText('FULL RTIC INDICATOR LAB');
  await expect(page.locator('#market-indicator-details > summary')).toContainText('14 visual panels');
  await expect(page.locator('#market-indicator-details > summary .indicator-lab-open')).toBeVisible();
  await page.locator('#market-indicator-details > summary').click();
  await expect(page.locator('#rticDataStatus')).toContainText('NO PROVIDER SCAN LOADED YET');
  await expect(page.locator('#rticScanOutput')).toContainText('Pick a result row');
  await expect(page.locator('#rticMacdReadout')).toContainText('Waiting for returned historical bars');
  await expect(page.locator('#rticStochReadout')).toContainText('Waiting for returned historical bars');
  await expect(page.locator('#rticAdvancedOscSettings > summary')).toContainText('Advanced MACD / Stochastic settings');
  await expect(page.locator('#rticProviderDetails > summary')).toContainText('Provider configuration status');
});


test('preview entry is remembered on reload and Jamal stays closed until requested', async ({ page }) => {
  mockSportsProviders(page);
  await enterNetwork(page);
  await page.reload();
  await expect(page.locator('#rolAccessGate')).toHaveCount(0);
  const dock = page.locator('#rolJamalDock');
  await expect(dock).toHaveJSProperty('open', false);
  await expect(dock.locator('iframe')).not.toHaveAttribute('src', /.+/);
  await page.route('https://agent.jotform.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Mock Jamal conversation</body></html>' }));
  await dock.locator(':scope > summary').click();
  await dock.getByRole('button', { name: 'Open Jamal here' }).click();
  await expect(dock.locator('iframe')).toHaveAttribute('src', /agent\.jotform\.com/);
  await dock.getByRole('button', { name: 'Close conversation' }).click();
  await expect(dock).toHaveJSProperty('open', false);
  await expect(dock.locator('iframe')).not.toHaveAttribute('src', /.+/);
});


test('mobile header keeps shared tools collapsed while Atlas Jamal and Radio remain floating', async ({ page }) => {
  mockSportsProviders(page);
  await page.setViewportSize({ width: 360, height: 800 });
  // Simulate saved zoom from a different workspace and late shared toolbar injection.
  await page.route('**/shared/rolyfe-global-tools.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.addEventListener('load',()=>{document.documentElement.style.zoom='1.5';const s=document.createElement('section');s.id='rol-global-tools';s.innerHTML='<div class="rol-global-compact"><span>1:40 PM</span><button id="rol-global-tools-toggle">Tools</button></div><div class="rol-global-accessibility"><select aria-label="Language"><option>English</option></select><button>Present / Cast</button></div><div id="rol-global-tools-content"><button id="rol-global-zoom-in">A+</button><button id="rol-global-zoom-reset">150%</button><span id="rol-global-status"></span></div>';document.querySelector('.topbar>.nav').append(s);});`
  }));
  await page.route('**/shared/radio-player.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `const r=document.createElement('div');r.id='rolRadioRoot';r.innerHTML='<button id="rolRadioLauncher">Radio</button>';document.body.append(r);`
  }));
  await enterNetwork(page);
  const dock=page.locator('#rolSportsMobileTools');
  await expect(dock).toHaveJSProperty('open', false);
  for(const id of ['rol-workspace-toggle','rol-global-tools']) {
    await expect(dock.locator('#'+id)).toHaveCount(1);
    await expect(dock.locator('#'+id)).toBeHidden();
  }
  const floating=page.locator('#rolSportsFloatingBar');
  await expect(floating).toBeVisible();
  for(const id of ['rol-ai-fab','rolCentralJamal','rolRadioLauncher']) await expect(floating.locator('#'+id)).toBeVisible();
  const bounds=await floating.locator('#rol-ai-fab,#rolCentralJamal,#rolRadioLauncher').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right}}));
  expect(bounds[0].right).toBeLessThanOrEqual(bounds[1].left+1);
  expect(bounds[1].right).toBeLessThanOrEqual(bounds[2].left+1);
  await expect(page.locator('.hero h1')).toBeVisible();
  expect(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).zoom))).toBe(1);
  const size=await page.evaluate(()=>({width:document.documentElement.clientWidth,body:document.body.scrollWidth}));
  expect(size.body).toBeLessThanOrEqual(size.width+2);
  await dock.locator('summary').click();
  await expect(floating.locator('#rolRadioLauncher')).toBeVisible();
  await dock.locator('#rol-workspace-toggle').click();
  await expect(page.locator('#rol-workspace-panel')).toHaveClass(/open/);
  await page.locator('#rolSportsHubClose').click();
  await expect(page.locator('#rol-workspace-panel')).not.toHaveClass(/open/);
  await dock.locator('#rol-global-zoom-in').click();
  await expect(dock.locator('#rol-global-zoom-reset')).toHaveText('110%');
  expect(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).zoom))).toBe(1);
  await dock.locator('summary').click();
  await expect(dock).toHaveJSProperty('open',false);
});


test('soccer match lineup stats and independent career data reach the agent on one tap', async ({page})=>{
  mockSportsProviders(page);
  const cors={'access-control-allow-origin':'*'};
  await page.route('**/apis/site/v2/sports/soccer/eng.1/summary**',route=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({rosters:[{team:{displayName:'Arsenal'},formation:'4-3-3',roster:[{starter:true,athlete:{id:'12345',displayName:'Fixture Goalkeeper'},position:{abbreviation:'GK'},stats:[{name:'saves',displayValue:'4'},{name:'goalsConceded',value:0}]}]}]})}));
  await page.route('**/apis/common/v3/sports/soccer/eng.1/athletes/12345',route=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({athlete:{id:'12345',displayName:'Fixture Goalkeeper',age:28,position:{displayName:'Goalkeeper'},team:{displayName:'Arsenal'}}})}));
  await page.route('**/v2/sports/soccer/leagues/eng.1/athletes/12345/statistics',route=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify({season:{year:2026},splits:{categories:[{name:'goalKeeping',stats:[{name:'saves',displayValue:'20'},{name:'cleanSheets',value:0}]}]}})}));
  await enterNetwork(page);
  await expect(page.locator('#scores-list')).toContainText('Arsenal');
  const details=page.locator('#scores-list .game-details').first();
  await details.locator('summary').first().click();
  const starters=details.locator('.player-stat-group').filter({hasText:'Starting players'});
  await starters.locator('summary').first().click();
  const card=starters.locator('.player-stat-card').first();
  await expect(card.locator('.player-stat-chip strong')).toHaveText(['4','0']);
  await card.locator('[data-sports-ask-player]').click();
  const reply=page.locator('#sportsAgentReply');
  await expect(reply).toContainText('Match statistics: saves 4');
  await expect(reply).toContainText('Age: 28');
  await expect(reply).toContainText('Additional league player statistics: saves: 20');
  await expect(reply).toContainText('2026');
  await expect(reply).not.toContainText('Select the agent button again');
});


test('Sports Agent groups every visible match by status and Jamal offers copyable questions', async ({page})=>{
  mockSportsProviders(page);
  await enterNetwork(page);
  await expect(page.locator('#scores-list')).toContainText('Arsenal');
  await page.evaluate(()=>{
    const list=document.getElementById('scores-list');
    const card=(league,status,name,score,live=false)=>'<article class="game'+(live?' is-live':'')+'"><div class="gamehead"><span>'+league+'</span><span>'+status+'</span></div><div class="teams"><div class="team"><span>'+name+' <small class="record">(7-5)</small></span><span class="score">'+score+'</span></div><div class="team"><span>Fixture Away</span><span class="score">0</span></div></div><details class="game-details"><summary>Stats</summary></details></article>';
    list.innerHTML=card('NFL','Final','Fixture Final','17')+card('College Football','LIVE · 3rd Quarter','Fixture Live','24',true)+card('NFL','Sun, December 6th at 1:00 PM EST','Fixture Upcoming','0');
  });
  await page.locator('#sportsAgent>summary').click();
  await page.locator('[data-sports-command="summarize scoreboard"]').click();
  const reply=page.locator('#sportsAgentReply');
  await expect(reply.locator('.agent-score-title')).toHaveText('Displayed scoreboard · 3 games');
  await expect(reply.locator('.agent-score-group[data-status="live"]')).toHaveJSProperty('open',true);
  await expect(reply.locator('.agent-score-group[data-status="final"]')).toHaveJSProperty('open',false);
  await reply.locator('.agent-score-group[data-status="final"]>summary').click();
  await expect(reply.locator('.agent-score-group[data-status="final"] .agent-score-identity strong').first()).toHaveText('Fixture Final');
  await expect(reply.locator('.agent-score-group[data-status="final"] .agent-score-identity small')).toHaveText('(7-5)');
  await reply.locator('.agent-score-group[data-status="upcoming"]>summary').click();
  await expect(reply.locator('.agent-score-group[data-status="upcoming"] .agent-score-value')).toHaveText(['—','—']);
  await reply.locator('.agent-score-group[data-status="live"] button').click();
  await expect(page.locator('#scores-list .is-live .game-details')).toHaveJSProperty('open',true);
  await page.locator('#sportsJamalQuestions').click();
  const guide=page.locator('#sportsJamalGuide');
  await expect(guide).toHaveJSProperty('open',true);
  await expect(page.locator('#rolJamalDock iframe')).not.toHaveAttribute('src',/.+/);
  await guide.getByText('Sports business & finance',{exact:true}).click();
  await guide.getByRole('button',{name:'Explain sports contracts, endorsements and sponsorships.'}).click();
  await expect(guide.locator('textarea')).toHaveValue('Explain sports contracts, endorsements and sponsorships.');
});
