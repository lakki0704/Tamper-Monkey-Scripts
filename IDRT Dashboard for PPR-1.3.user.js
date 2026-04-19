// ==UserScript==
// @name        IDRT Dashboard for PPR
// @namespace   idrt-dashboard-ppr-resizable
// @version     1.3
// @description Resizable IDRT dashboard on PPR page with live data fetching
// @match       https://fclm-portal.amazon.com/reports/processPathRollup?*
// @grant       GM_addStyle
// @grant       GM_xmlhttpRequest
// @connect     fclm-portal.amazon.com
// @require     https://ajax.googleapis.com/ajax/libs/jquery/3.5.1/jquery.min.js
// ==/UserScript==

(function() {
    'use strict';

    const REFRESH_INTERVAL = 5 * 60 * 1000;
    const IDRT_FUNCTION_ID = '4300018946';

    let refreshTimer;
    let currentData = null;

    GM_addStyle(`
        #idrt-dashboard-container {
            position: fixed;
            top: 30px;
            right: 20px;
            width: 380px;
            max-height: 75vh;
            background: linear-gradient(135deg, #0d3b4f 0%, #1a5570 100%);
            border-radius: 8px;
            box-shadow: 0 6px 24px rgba(0,0,0,0.3);
            z-index: 9999;
            resize: both;
            overflow: auto;
            min-width: 300px;
            min-height: 400px;
        }

        .idrt-header {
            background: linear-gradient(135deg, #006d77 0%, #0a9396 50%, #005f73 100%);
            padding: 10px 12px;
            text-align: center;
            border-bottom: 2px solid #00d4ff;
            position: relative;
            border-radius: 8px 8px 0 0;
        }

        .idrt-title {
            font-size: 15px;
            font-weight: bold;
            color: #ffffff;
            text-shadow: 0 2px 4px rgba(0,0,0,0.5);
            letter-spacing: 0.5px;
            margin-bottom: 3px;
        }

        .idrt-subtitle {
            font-size: 9px;
            color: #00d4ff;
            font-weight: 600;
        }

        .idrt-date-display {
            background: linear-gradient(135deg, #e0f7fa 0%, #b2ebf2 100%);
            padding: 8px 12px;
            text-align: center;
            border-bottom: 1px solid #00acc1;
            font-size: 11px;
            font-weight: 600;
            color: #006d77;
        }

        .idrt-controls {
            background: linear-gradient(135deg, #e0f7fa 0%, #b2ebf2 100%);
            padding: 10px;
            border-bottom: 1px solid #00acc1;
        }

        .idrt-refresh-btn {
            background: linear-gradient(135deg, #00acc1 0%, #0097a7 100%);
            color: white;
            border: none;
            padding: 6px 12px;
            border-radius: 4px;
            font-weight: bold;
            cursor: pointer;
            box-shadow: 0 2px 8px rgba(0,172,193,0.3);
            transition: all 0.3s ease;
            width: 100%;
            font-size: 11px;
        }

        .idrt-refresh-btn:hover {
            transform: translateY(-1px);
            box-shadow: 0 4px 12px rgba(0,172,193,0.4);
        }

        .idrt-stats {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
            padding: 10px;
            background: linear-gradient(135deg, #e0f7fa 0%, #b2ebf2 100%);
        }

        .idrt-stat-box {
            background: white;
            border-radius: 5px;
            padding: 8px;
            text-align: center;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            border-left: 3px solid #00acc1;
        }

        .idrt-stat-label {
            font-size: 9px;
            color: #006d77;
            font-weight: 600;
            margin-bottom: 3px;
        }

        .idrt-stat-value {
            font-size: 16px;
            font-weight: bold;
            color: #005f73;
        }

        .idrt-table-container {
            padding: 10px;
            background: white;
            max-height: 300px;
            overflow-y: auto;
        }

        .idrt-table {
            width: 100%;
            border-collapse: collapse;
            background: white;
            font-size: 10px;
        }

        .idrt-table thead {
            background: linear-gradient(135deg, #006d77 0%, #0a9396 100%);
            position: sticky;
            top: 0;
            z-index: 10;
        }

        .idrt-table th {
            padding: 6px 5px;
            text-align: left;
            color: white;
            font-weight: 600;
            font-size: 9px;
            text-transform: uppercase;
            letter-spacing: 0.3px;
        }

        .idrt-table tbody tr {
            border-bottom: 1px solid #f0f0f0;
            transition: background-color 0.2s ease;
        }

        .idrt-table tbody tr:hover {
            background-color: #e0f7fa;
        }

        .idrt-table td {
            padding: 6px 5px;
            font-size: 10px;
            color: #495057;
            word-wrap: break-word;
            max-width: 150px;
        }

        .status-active {
            background: linear-gradient(135deg, #28A745 0%, #20873A 100%);
            color: white;
            padding: 2px 6px;
            border-radius: 3px;
            font-weight: bold;
            font-size: 8px;
            display: inline-block;
        }

        .status-inactive {
            background: linear-gradient(135deg, #6c757d 0%, #5A6268 100%);
            color: white;
            padding: 2px 6px;
            border-radius: 3px;
            font-weight: bold;
            font-size: 8px;
            display: inline-block;
        }

        .idrt-loading {
            text-align: center;
            padding: 20px;
            font-size: 12px;
            color: #006d77;
            font-weight: 600;
        }

        .idrt-error {
            text-align: center;
            padding: 20px;
            font-size: 11px;
            color: #dc3545;
            font-weight: 600;
        }

        .last-updated {
            text-align: center;
            padding: 6px;
            font-size: 8px;
            color: #006d77;
            background: #e0f7fa;
            font-style: italic;
            border-radius: 0 0 8px 8px;
        }

        .idrt-close-btn {
            position: absolute;
            top: 6px;
            right: 6px;
            background: rgba(255,255,255,0.2);
            color: white;
            border: none;
            width: 20px;
            height: 20px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 13px;
            line-height: 1;
            z-index: 2;
            transition: all 0.3s ease;
        }

        .idrt-close-btn:hover {
            background: rgba(255,255,255,0.3);
            transform: rotate(90deg);
        }

        .idrt-spinner {
            border: 2px solid #e0f7fa;
            border-top: 2px solid #00acc1;
            border-radius: 50%;
            width: 30px;
            height: 30px;
            animation: spin 1s linear infinite;
            margin: 12px auto;
        }

        @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
        }

        .idrt-resize-hint {
            position: absolute;
            bottom: 2px;
            right: 2px;
            font-size: 10px;
            color: rgba(0,109,119,0.3);
            pointer-events: none;
        }
    `);

    function getWarehouseId() {
        const urlParams = new URLSearchParams(window.location.search);
        return urlParams.get('warehouseId') || 'HYD3';
    }

    function getCurrentDateFromURL() {
        const urlParams = new URLSearchParams(window.location.search);
        const startDateDay = urlParams.get('startDateDay');
        if (startDateDay) {
            return startDateDay.replace(/%2F/g, '-').replace(/\//g, '-');
        }
        return new Date().toISOString().split('T')[0];
    }

    function formatDate(dateString) {
        const date = new Date(dateString);
        const options = { year: 'numeric', month: 'short', day: 'numeric' };
        return date.toLocaleDateString('en-US', options);
    }

    function formatMinutes(minutes) {
        const hours = Math.floor(minutes / 60);
        const mins = Math.round(minutes % 60);
        return `${hours}h ${mins}m`;
    }

    function parseDecimalHoursToMinutes(decimalHours) {
        const hours = parseFloat(decimalHours);
        if (isNaN(hours)) return 0;
        return Math.round(hours * 60);
    }

    function isValidEmployeeId(id) {
        if (!id || id.trim() === '') return false;
        const trimmedId = id.trim();
        if (!/^\d+$/.test(trimmedId)) return false;
        if (trimmedId.length < 6) return false;
        return true;
    }

    function isValidAAName(name) {
        if (!name || name.trim() === '') return false;
        const trimmedName = name.trim();
        if (/^\d+$/.test(trimmedName)) return false;
        if (/^\d+\.\d+$/.test(trimmedName)) return false;
        if (trimmedName.toLowerCase().includes('total')) return false;
        if (!/[a-zA-Z]/.test(trimmedName)) return false;
        return true;
    }

    function sortDataByTime(data) {
        return data.sort((a, b) => b.totalMinutes - a.totalMinutes);
    }

    function buildFunctionRollupURL(date) {
        const warehouseId = getWarehouseId();
        const startDate = date + 'T00:00:00.000';
        const endDateObj = new Date(date);
        endDateObj.setDate(endDateObj.getDate() + 1);
        const endDate = endDateObj.toISOString().split('T')[0] + 'T00:00:00.000';

        return `https://fclm-portal.amazon.com/reports/functionRollup?warehouseId=${warehouseId}&spanType=Day&startDate=${startDate}&endDate=${endDate}&reportFormat=HTML&processId=01003012`;
    }

    function fetchIDRTData(date, callback) {
        const url = buildFunctionRollupURL(date);

        GM_xmlhttpRequest({
            method: 'GET',
            url: url,
            onload: function(response) {
                if (response.status === 200) {
                    const parser = new DOMParser();
                    const doc = parser.parseFromString(response.responseText, 'text/html');
                    const result = extractIDRTDataFromHTML(doc);
                    callback(result);
                } else {
                    callback({ error: 'Failed to fetch IDRT data. Status: ' + response.status });
                }
            },
            onerror: function() {
                callback({ error: 'Network error while fetching IDRT data.' });
            }
        });
    }

    function extractIDRTDataFromHTML(doc) {
        const associateData = [];

        const idrtRow = doc.querySelector(`#function-${IDRT_FUNCTION_ID}`);

        if (!idrtRow) {
            return { error: 'IDRT function not found in Function Rollup data.' };
        }

        const parentTable = idrtRow.closest('table');

        if (!parentTable) {
            return { error: 'Could not find IDRT table structure.' };
        }

        const employeeRows = parentTable.querySelectorAll('tr.empl-all, tr[class*="empl-"]');

        if (employeeRows.length === 0) {
            return { error: 'No employee rows found in IDRT table.' };
        }

        employeeRows.forEach(row => {
            const cells = row.querySelectorAll('td');

            if (cells.length >= 9) {
                const employeeIdLink = cells[1]?.querySelector('a');
                const employeeId = employeeIdLink?.innerText.trim() || cells[1]?.innerText.trim();

                const employeeNameLink = cells[2]?.querySelector('a');
                const aaName = employeeNameLink?.innerText.trim() || cells[2]?.innerText.trim();

                const totalTimeCell = cells[8]?.innerText.trim();

                if (isValidEmployeeId(employeeId) && isValidAAName(aaName)) {
                    const totalMinutes = parseDecimalHoursToMinutes(totalTimeCell);
                    const isActive = totalMinutes > 0;

                    associateData.push({
                        employeeId: employeeId,
                        aaName: aaName,
                        status: isActive ? 'Active' : 'Inactive',
                        totalMinutes: totalMinutes
                    });
                }
            }
        });

        if (associateData.length === 0) {
            return { error: 'No associate data found in IDRT table.' };
        }

        return { data: sortDataByTime(associateData) };
    }

    function renderDashboard(data, isLoading = false) {
        let existing = document.getElementById('idrt-dashboard-container');
        if (existing) existing.remove();

        const warehouseId = getWarehouseId();
        const currentDate = getCurrentDateFromURL();
        const formattedDate = formatDate(currentDate);

        const container = document.createElement('div');
        container.id = 'idrt-dashboard-container';

        if (isLoading) {
            container.innerHTML = `
                <div class="idrt-header">
                    <button class="idrt-close-btn" id="idrt-close-btn">×</button>
                    <div class="idrt-title">IDRT Dashboard - ${warehouseId}</div>
                    <div class="idrt-subtitle">Fetching live data...</div>
                </div>
                <div class="idrt-date-display">Date: ${formattedDate}</div>
                <div class="idrt-loading">
                    <div class="idrt-spinner"></div>
                    Loading...
                </div>
                <div class="idrt-resize-hint">⇲</div>
            `;
        } else if (data.error) {
            container.innerHTML = `
                <div class="idrt-header">
                    <button class="idrt-close-btn" id="idrt-close-btn">×</button>
                    <div class="idrt-title">IDRT Dashboard - ${warehouseId}</div>
                    <div class="idrt-subtitle">Auto-refreshes every 5 min</div>
                </div>
                <div class="idrt-date-display">Date: ${formattedDate}</div>
                <div class="idrt-controls">
                    <button class="idrt-refresh-btn" id="idrt-refresh-btn">Refresh Now</button>
                </div>
                <div class="idrt-error">${data.error}</div>
                <div class="idrt-resize-hint">⇲</div>
            `;
        } else {
            const activeCount = data.data.filter(a => a.status === 'Active').length;
            const totalMinutes = data.data.reduce((sum, a) => sum + a.totalMinutes, 0);
            const avgMinutes = data.data.length > 0 ? totalMinutes / data.data.length : 0;

            let tableRows = '';
            data.data.forEach(associate => {
                tableRows += `
                    <tr>
                        <td>${associate.employeeId}</td>
                        <td title="${associate.aaName}">${associate.aaName}</td>
                        <td><span class="status-${associate.status.toLowerCase()}">${associate.status}</span></td>
                        <td>${formatMinutes(associate.totalMinutes)}</td>
                    </tr>
                `;
            });

            container.innerHTML = `
                <div class="idrt-header">
                    <button class="idrt-close-btn" id="idrt-close-btn">×</button>
                    <div class="idrt-title">IDRT Dashboard - ${warehouseId}</div>
                    <div class="idrt-subtitle">Auto-refreshes every 5 min</div>
                </div>

                <div class="idrt-date-display">Date: ${formattedDate}</div>

                <div class="idrt-controls">
                    <button class="idrt-refresh-btn" id="idrt-refresh-btn">Refresh Now</button>
                </div>

                <div class="idrt-stats">
                    <div class="idrt-stat-box">
                        <div class="idrt-stat-label">Total AAs</div>
                        <div class="idrt-stat-value">${data.data.length}</div>
                    </div>
                    <div class="idrt-stat-box">
                        <div class="idrt-stat-label">Active</div>
                        <div class="idrt-stat-value">${activeCount}</div>
                    </div>
                    <div class="idrt-stat-box">
                        <div class="idrt-stat-label">Total Time</div>
                        <div class="idrt-stat-value">${formatMinutes(totalMinutes)}</div>
                    </div>
                    <div class="idrt-stat-box">
                        <div class="idrt-stat-label">Avg Time</div>
                        <div class="idrt-stat-value">${formatMinutes(avgMinutes)}</div>
                    </div>
                </div>

                <div class="idrt-table-container">
                    <table class="idrt-table">
                        <thead>
                            <tr>
                                <th>Emp ID</th>
                                <th>AA Name</th>
                                <th>Status</th>
                                <th>Time</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${tableRows || '<tr><td colspan="4" style="text-align:center; padding:15px;">No associates in IDRT</td></tr>'}
                        </tbody>
                    </table>
                </div>

                <div class="last-updated">Updated: ${new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })}</div>
                <div class="idrt-resize-hint">⇲</div>
            `;
        }

        document.body.appendChild(container);

        const closeBtn = document.getElementById('idrt-close-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', function() {
                container.remove();
                if (refreshTimer) clearInterval(refreshTimer);
            });
        }

        const refreshBtn = document.getElementById('idrt-refresh-btn');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', function() {
                loadDashboard();
            });
        }
    }

    function loadDashboard(date) {
        const targetDate = date || getCurrentDateFromURL();

        renderDashboard({}, true);

        fetchIDRTData(targetDate, function(result) {
            currentData = result;
            renderDashboard(result);
            startAutoRefresh();
        });
    }

    function startAutoRefresh() {
        if (refreshTimer) {
            clearInterval(refreshTimer);
        }

        refreshTimer = setInterval(function() {
            loadDashboard();
        }, REFRESH_INTERVAL);
    }

    function init() {
        setTimeout(function() {
            loadDashboard();
        }, 2000);
    }

    window.addEventListener('load', init);

})();

