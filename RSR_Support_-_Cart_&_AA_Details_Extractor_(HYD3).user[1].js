
// ==UserScript==
// @name         RSR Support - Cart & AA Details Extractor (HYD3)
// @namespace    http://tampermonkey.net/
// @version      10.0
// @description  FCLM extracts logins → opens FC Research tabs in parallel batches → tabs auto-parse & close → results collected. Last 2 days.
// @author       lakkisat
// @match        https://fclm-portal.amazon.com/reports/functionRollup*
// @match        https://qi-fcresearch-eu.corp.amazon.com/HYD3/results*
// @connect      fclm-portal.amazon.com
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        window.close
// ==/UserScript==

(function () {
    'use strict';

    // ============================================================
    // CONFIG
    // ============================================================
    const WAREHOUSE_ID = "HYD3";
    const EXPORT_FILENAME = "RSR_Support_Cart_Details";
    const FCRESEARCH_BASE = "https://qi-fcresearch-eu.corp.amazon.com";
    const BATCH_SIZE = 2; // Tabs opened in parallel (reduced for reliability)

    const CART_PATTERNS = [
        /^tsob[A-Za-z0-9]+/i,
        /^tscon[A-Za-z0-9]+/i,
        /^SC\d+/i,
        /^SCN\d+/i,
    ];

    const NOW = new Date();
    const TODAY_ISO = NOW.toISOString().split('T')[0];
    const YESTERDAY = new Date(NOW.getTime() - 86400000);
    const YESTERDAY_ISO = YESTERDAY.toISOString().split('T')[0];

    const RSR_SUBFUNCTIONS_INCLUDE = ['Bin Consolidation', 'Empty Pallet Removal', 'RSR Ambassador'];
    const RSR_SUBFUNCTIONS_EXCLUDE = ['IDRT', 'RSR 5S'];

    // ============================================================
    // PAGE ROUTER
    // ============================================================
    if (window.location.href.includes('fclm-portal.amazon.com/reports/functionRollup')) {
        setTimeout(initFCLM, 2500);
    } else if (window.location.href.includes('qi-fcresearch-eu.corp.amazon.com')) {
        setTimeout(initFCResearch, 2000);
    }

    // ============================================================
    // ===================== FCLM PAGE ============================
    // ============================================================
    let allResults = [];
    let totalAAs = 0;
    let resultsReceived = 0;
    let resolveWaitFn = null;

    function initFCLM() {
        addStyles();
        document.body.insertAdjacentHTML('beforeend', '<button id="rsr-btn">📋 Extract RSR Support Carts</button>');
        document.getElementById('rsr-btn').addEventListener('click', run);

        // Listen for results from FC Research tabs
        GM_addValueChangeListener('rsr_result_data', (name, oldV, newV, remote) => {
            if (remote && newV) {
                try { onResult(JSON.parse(newV)); } catch(e) {}
            }
        });
    }

    function addStyles() {
        document.head.insertAdjacentHTML('beforeend', `<style>
            #rsr-btn{position:fixed;top:10px;right:10px;z-index:99999;padding:10px 20px;background:#FF9900;color:#000;border:none;border-radius:5px;font-size:14px;font-weight:bold;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,0.3)}
            #rsr-btn:hover{background:#FFB84D}#rsr-btn:disabled{background:#999;cursor:wait;color:#fff}
            .rsr-toast{position:fixed;bottom:20px;right:20px;background:#232F3E;color:#fff;padding:14px 22px;border-radius:8px;z-index:99998;font-size:13px;box-shadow:0 2px 8px rgba(0,0,0,0.3);max-width:500px}
            .rsr-bar{width:100%;height:6px;background:#eee;border-radius:3px;margin-top:8px;overflow:hidden}.rsr-bar-fill{height:100%;background:#FF9900;border-radius:3px;transition:width 0.3s}
            .rsr-overlay{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);z-index:999999;display:flex;align-items:center;justify-content:center}
            .rsr-modal{background:#fff;border-radius:8px;padding:24px;max-width:950px;max-height:85vh;overflow-y:auto;box-shadow:0 4px 20px rgba(0,0,0,0.3);width:93%}
            .rsr-table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px}
            .rsr-table th{background:#232F3E;color:#fff;padding:8px 10px;border:1px solid #ddd;text-align:left}
            .rsr-table td{padding:6px 10px;border:1px solid #ddd}.rsr-table tr:nth-child(even){background:#f9f9f9}.rsr-table tr:hover{background:#e8f4fd}
            .rsr-btn{padding:8px 16px;border:none;border-radius:4px;cursor:pointer;font-size:13px}.rsr-btn-green{background:#4CAF50;color:#fff}.rsr-btn-blue{background:#2196F3;color:#fff}.rsr-btn-gray{background:#ccc;color:#333}
        </style>`);
    }

    function toast(msg, pct=null) {
        let t = document.getElementById('rsr-toast');
        if (!t) { document.body.insertAdjacentHTML('beforeend','<div id="rsr-toast" class="rsr-toast"></div>'); t = document.getElementById('rsr-toast'); }
        t.innerHTML = msg + (pct!==null?`<div class="rsr-bar"><div class="rsr-bar-fill" style="width:${pct}%"></div></div>`:'');
        t.style.display='block';
    }

    async function run() {
        const btn = document.getElementById('rsr-btn');
        btn.disabled = true; btn.innerHTML = '⏳ Working...';
        allResults = []; resultsReceived = 0;

        try {
            // Step 1: Extract employees
            toast('🔍 Extracting AAs...');
            const emps = extractEmployees();
            if (!emps.length) { toast('⚠️ No employees found.'); btn.disabled=false; btn.innerHTML='📋 Extract RSR Support Carts'; return; }

            // Step 2: Resolve logins
            toast(`🔄 Resolving ${emps.length} logins...`, 0);
            for (let i = 0; i < emps.length; i++) {
                toast(`🔄 Resolving: <strong>${emps[i].name||emps[i].badgeId}</strong> (${i+1}/${emps.length})`, Math.round(i/emps.length*100));
                emps[i].login = await fetchLogin(emps[i].badgeId) || emps[i].badgeId;
                await sleep(400);
            }
            const valid = emps.filter(e => e.login !== e.badgeId);
            if (!valid.length) { toast('⚠️ No logins resolved.'); btn.disabled=false; btn.innerHTML='📋 Extract RSR Support Carts'; return; }

            // Step 3: Open FC Research tabs in parallel batches
            totalAAs = valid.length;
            GM_setValue('rsr_result_data', '');

            toast(`🛒 Opening ${valid.length} FC Research tabs (batches of ${BATCH_SIZE})...<br><small>Tabs will auto-close. Refocus this window to continue working.</small>`, 0);

            for (let b = 0; b < valid.length; b += BATCH_SIZE) {
                const batch = valid.slice(b, b + BATCH_SIZE);

                // Open batch of tabs
                batch.forEach(emp => {
                    window.open(`${FCRESEARCH_BASE}/${WAREHOUSE_ID}/results?s=${emp.login}#container-history-nav`, '_blank');
                });

                // Immediately refocus this window
                window.focus();

                // Wait for batch results (45s timeout for reliability)
                await waitForBatch(batch.map(e => e.login), 45000);

                toast(`🛒 Progress: <strong>${Math.min(b+BATCH_SIZE, valid.length)}/${valid.length}</strong>`, Math.round(Math.min(b+BATCH_SIZE, valid.length)/valid.length*100));
            }

            toast(''); document.getElementById('rsr-toast').style.display='none';
            showResults(allResults);

        } catch(err) { toast(`❌ ${err.message}`); }
        btn.disabled=false; btn.innerHTML='📋 Extract RSR Support Carts';
    }

    function waitForBatch(logins, timeout) {
        return new Promise(resolve => {
            const start = Date.now();
            const iv = setInterval(() => {
                const done = logins.every(l => allResults.some(r => r.aaId === l));
                if (done || Date.now()-start > timeout) {
                    clearInterval(iv);
                    logins.forEach(l => { if (!allResults.some(r=>r.aaId===l)) allResults.push({cartId:'Timeout',aaId:l,pendingUnits:0}); });
                    resolve();
                }
            }, 500);
        });
    }

    function onResult(data) {
        if (!data || !data.login) return;
        if (allResults.some(r => r.aaId === data.login)) return;
        resultsReceived++;
        if (data.carts && data.carts.length > 0) {
            data.carts.forEach(c => allResults.push({ cartId: c.cartId, aaId: data.login, pendingUnits: c.pendingUnits }));
        } else {
            allResults.push({ cartId: 'No carts found', aaId: data.login, pendingUnits: 0 });
        }
    }

    // ── Employee extraction ──
    function extractEmployees() {
        const emps=[],seen=new Set();
        document.querySelectorAll('caption').forEach(cap => {
            const t=cap.textContent.trim().toUpperCase();
            if (RSR_SUBFUNCTIONS_EXCLUDE.some(f=>t.includes(f.toUpperCase()))) return;
            if (!RSR_SUBFUNCTIONS_INCLUDE.some(f=>t.includes(f.toUpperCase()))) return;
            const table=cap.closest('table'); if(!table)return;
            table.querySelectorAll('a[href*="employeeId"]').forEach(a=>{
                const m=(a.getAttribute('href')||'').match(/employeeId=(\d+)/); if(!m)return;
                const id=m[1]; if(seen.has(id))return;
                const txt=a.textContent.trim();
                if(txt&&!txt.match(/^\d+$/)){const ex=emps.find(e=>e.badgeId===id);if(ex)ex.name=txt;else{emps.push({badgeId:id,name:txt,login:null});seen.add(id);}}
                else if(txt.match(/^\d+$/)&&!seen.has(id)){emps.push({badgeId:id,name:'',login:null});seen.add(id);}
            });
        });
        return emps;
    }

    // ── Login resolution ──
    function fetchLogin(badgeId) {
        return new Promise(resolve => {
            GM_xmlhttpRequest({
                method:'GET',
                url:`https://fclm-portal.amazon.com/employee/timeDetails?employeeId=${badgeId}&warehouseId=${WAREHOUSE_ID}&spanType=Day&startDateDay=${encodeURIComponent(TODAY_ISO.replace(/-/g,'/'))}`,
                headers:{'Accept':'text/html'},timeout:12000,
                onload:r=>{
                    if(r.status===200){
                        let m=r.responseText.match(/\(([a-z][a-z0-9]{2,12})\)\s*<\//);if(m){resolve(m[1]);return;}
                        m=r.responseText.match(/>Login<\/t[dh]>[\s\S]{0,200}?>([a-z][a-z0-9]{2,12})</);if(m){resolve(m[1]);return;}
                        m=r.responseText.match(/Login\s*<\/[^>]+>\s*<[^>]+>\s*([a-z][a-z0-9]{2,12})/);if(m){resolve(m[1]);return;}
                    }
                    resolve(null);
                },onerror:()=>resolve(null),ontimeout:()=>resolve(null)
            });
        });
    }

    // ── Results display ──
    function showResults(records) {
        const totalPending=records.reduce((s,r)=>s+r.pendingUnits,0);
        const carts=records.filter(r=>!['No carts found','Error','Timeout'].includes(r.cartId)).length;
        const aas=[...new Set(records.map(r=>r.aaId))].length;
        let h=`<div style="margin-bottom:12px;font-size:13px;color:#555;line-height:1.8">
            <strong>📍</strong> ${WAREHOUSE_ID} | <strong>📅</strong> ${YESTERDAY_ISO} to ${TODAY_ISO} | <strong>👥</strong> ${aas} AAs | <strong>🛒</strong> ${carts} carts | <strong>📦</strong> <span style="color:#d32f2f;font-weight:bold">${totalPending}</span> pending
        </div><table class="rsr-table"><thead><tr><th>#</th><th>Cart ID</th><th>AA ID</th><th style="text-align:center">Pending Units</th></tr></thead><tbody>`;
        records.forEach((r,i)=>{
            const c=r.pendingUnits>50?'#d32f2f':r.pendingUnits>20?'#f57c00':'#2e7d32';
            const bad=['No carts found','Error','Timeout'].includes(r.cartId);
            h+=`<tr><td>${i+1}</td><td style="${bad?'color:#999;font-style:italic':'font-family:monospace;font-weight:bold;color:#1565c0'}">${r.cartId}</td><td><strong>${r.aaId}</strong></td><td style="text-align:center;color:${c};font-weight:bold">${r.pendingUnits}</td></tr>`;
        });
        h+='</tbody></table>';
        const ov=document.createElement('div');ov.id='rsr-modal';ov.className='rsr-overlay';
        ov.innerHTML=`<div class="rsr-modal"><h2 style="margin:0 0 15px;font-size:16px;color:#232F3E">📋 RSR Support Carts (${aas} AAs, ${carts} carts)</h2>${h}<div style="margin-top:15px;display:flex;gap:8px"><button class="rsr-btn rsr-btn-gray" id="rsr-x">✕ Close</button><button class="rsr-btn rsr-btn-green" id="rsr-cp">📋 Copy</button><button class="rsr-btn rsr-btn-blue" id="rsr-dl">💾 CSV</button></div></div>`;
        document.body.appendChild(ov);
        document.getElementById('rsr-x').onclick=()=>ov.remove();
        ov.addEventListener('click',e=>{if(e.target===ov)ov.remove();});
        document.getElementById('rsr-cp').onclick=()=>{
            let t=`Cart ID\tAA ID\tPending Units\n`;records.forEach(r=>{t+=`${r.cartId}\t${r.aaId}\t${r.pendingUnits}\n`;});
            navigator.clipboard.writeText(t).then(()=>{document.getElementById('rsr-cp').textContent='✅ Copied!';setTimeout(()=>document.getElementById('rsr-cp').innerHTML='📋 Copy',2000);});
        };
        document.getElementById('rsr-dl').onclick=()=>{
            let csv='Cart ID,AA ID,Pending Units\n';records.forEach(r=>{csv+=`"${r.cartId}","${r.aaId}",${r.pendingUnits}\n`;});
            const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=`${EXPORT_FILENAME}_${WAREHOUSE_ID}_${TODAY_ISO.replace(/-/g,'')}.csv`;a.click();
        };
    }

    // ============================================================
    // ================ FC RESEARCH PAGE ==========================
    // Auto-reads the rendered Inventory History table, sends back
    // ============================================================
    function initFCResearch() {
        const params = new URLSearchParams(window.location.search);
        const login = params.get('s');
        if (!login || login === 'test') return;

        // Only run if triggered by our script (check if there's pending data)
        const pending = GM_getValue('rsr_result_data', null);
        // Always try — if this page was opened by our script it'll have a login in URL
        console.log(`[RSR-FCR] Loaded for: ${login}`);
        waitForTable(login);
    }

    function waitForTable(login) {
        let attempts = 0;
        const iv = setInterval(() => {
            attempts++;
            const tables = document.querySelectorAll('table');

            for (const table of tables) {
                const rows = table.querySelectorAll('tr');
                if (rows.length < 3) continue;

                // Check if this is the inventory history table (11+ columns)
                const testRow = rows[1] || rows[0];
                const cells = testRow?.querySelectorAll('td');
                if (cells && cells.length >= 11) {
                    clearInterval(iv);
                    console.log(`[RSR-FCR] Table found: ${rows.length} rows`);
                    const carts = parseTable(rows);
                    sendResult(login, carts);
                    return;
                }
            }

            // Also check "Showing X to Y of Z entries"
            if (attempts > 5) {
                const text = document.body.innerText;
                if (text.includes('Showing') && text.includes('entries')) {
                    // Try parsing all tables
                    const carts = parseAllTables();
                    if (carts.length > 0 || attempts > 15) {
                        clearInterval(iv);
                        sendResult(login, carts);
                        return;
                    }
                }
            }

            if (attempts >= 25) {
                clearInterval(iv);
                console.warn(`[RSR-FCR] Timeout for ${login}`);
                sendResult(login, []);
            }
        }, 1000);
    }

    function parseTable(rows) {
        const cartUnits = {};
        for (let i = 0; i < rows.length; i++) {
            const cells = rows[i].querySelectorAll('td');
            if (cells.length < 11) continue;

            const dateText = (cells[0]?.textContent||'').trim();
            const quantity = parseInt(cells[7]?.textContent?.trim()) || 0;
            const oldBin = (cells[9]?.textContent||'').trim();
            const newBin = (cells[10]?.textContent||'').trim();

            // Accept today or yesterday
            if (!dateText.startsWith(TODAY_ISO) && !dateText.startsWith(YESTERDAY_ISO)) continue;

            if (isCart(newBin)) { if(!cartUnits[newBin])cartUnits[newBin]={in:0,out:0}; cartUnits[newBin].in+=quantity; }
            if (isCart(oldBin)) { if(!cartUnits[oldBin])cartUnits[oldBin]={in:0,out:0}; cartUnits[oldBin].out+=quantity; }
        }
        return Object.entries(cartUnits).map(([id,u])=>({cartId:id,pendingUnits:Math.max(0,u.in-u.out)})).sort((a,b)=>b.pendingUnits-a.pendingUnits);
    }

    function parseAllTables() {
        const cartUnits = {};
        document.querySelectorAll('table').forEach(table => {
            const rows = table.querySelectorAll('tr');
            for (let i=0;i<rows.length;i++) {
                const cells=rows[i].querySelectorAll('td');
                if(cells.length<11)continue;
                const dateText=(cells[0]?.textContent||'').trim();
                const quantity=parseInt(cells[7]?.textContent?.trim())||0;
                const oldBin=(cells[9]?.textContent||'').trim();
                const newBin=(cells[10]?.textContent||'').trim();
                if(!dateText.startsWith(TODAY_ISO)&&!dateText.startsWith(YESTERDAY_ISO))continue;
                if(isCart(newBin)){if(!cartUnits[newBin])cartUnits[newBin]={in:0,out:0};cartUnits[newBin].in+=quantity;}
                if(isCart(oldBin)){if(!cartUnits[oldBin])cartUnits[oldBin]={in:0,out:0};cartUnits[oldBin].out+=quantity;}
            }
        });
        return Object.entries(cartUnits).map(([id,u])=>({cartId:id,pendingUnits:Math.max(0,u.in-u.out)})).sort((a,b)=>b.pendingUnits-a.pendingUnits);
    }

    function sendResult(login, carts) {
        console.log(`[RSR-FCR] Sending: ${login} → ${carts.length} carts`, carts);
        GM_setValue('rsr_result_data', JSON.stringify({ login, carts, ts: Date.now() }));
        // Auto-close tab ONLY if it was opened by our script (has window.opener)
        // Manual tabs opened by the user won't have window.opener
        if (window.opener) {
            setTimeout(() => window.close(), 1500);
        }
    }

    // ============================================================
    // SHARED
    // ============================================================
    function isCart(t) { return t && CART_PATTERNS.some(p => p.test(t)); }
    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

})();
