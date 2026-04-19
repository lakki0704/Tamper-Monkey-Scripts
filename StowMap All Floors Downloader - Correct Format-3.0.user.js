

// ==UserScript==
// @name         StowMap All Floors Downloader - Correct Format
// @namespace    http://tampermonkey.net/
// @version      3.0
// @description  Download all floors data from StowMap with correct column format
// @author       You
// @match        https://stowmap-eu.amazon.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(async () => {
    'use strict';

    console.log('=== STOWMAP SCRIPT LOADED ===');

    function createDownloadButton() {
        console.log('Creating button...');

        const button = document.createElement('button');
        button.id = 'all-floors-download-btn';
        button.innerHTML = '📥Download All Floors';
        button.style.cssText = 'position: fixed !important; top: 10px !important; right: 10px !important; z-index: 999999 !important; padding: 13px 20px !important; background-color: #000000 !important; color: white !important; border: 2px solid #000 !important; border-radius: 5px !important; cursor: pointer !important; font-weight: bold !important; font-size: 14px !important; box-shadow: 0 4px 8px rgba(0,0,0,0.5) !important; display: block !important;';

        button.onclick = function() {
            startDownloadProcess();
        };

        document.body.insertBefore(button, document.body.firstChild);
        console.log('Button added to page');
    }

    function startDownloadProcess() {
        updateStatus('Starting download process...');
        downloadFloorData();
    }



    const selectFloor = async (floorNumber) => {
        const floorSelect = document.getElementById('floorId');

        if (floorSelect) {
            console.log('Selecting floor ' + floorNumber);
            floorSelect.value = floorNumber;

            // Trigger change event to ensure floor selection is registered
            floorSelect.dispatchEvent(new Event('change', { bubbles: true }));

            // Wait for floor data to load
            await new Promise(resolve => setTimeout(resolve, 1000));

            let floorDataDownloadButton = document.getElementById("download");

            // Click the download button
            console.log(`Floor ${floorNumber} download initiated`);
            floorDataDownloadButton.click();

            // Wait for download to initiate before moving to next floor
            console.log(`Waiting 0 seconds`);
            // await new Promise(resolve => setTimeout(resolve, 15000));
            console.log(`Waited 0 seconds`);

            console.log(`Next`);
        } else {
            console.error('Floor selector not found');
        }
    };

    // Usage for all floors sequentially
    const downloadFloorData = async () => {
        const FLOORS = [1, 2, 3, 4];

        for (const floor of FLOORS) {
            await selectFloor(floor);
        }

        console.log('All floor downloads initiated!');
    };


    function updateStatus(message) {
        let statusDiv = document.getElementById('tampermonkey-status');
        if (!statusDiv) {
            statusDiv = document.createElement('div');
            statusDiv.id = 'tampermonkey-status';
            statusDiv.style.cssText = 'position: fixed !important; top: 70px !important; right: 10px !important; z-index: 999999 !important; padding: 12px 16px !important; background-color: #232F3E !important; color: white !important; border-radius: 4px !important; max-width: 300px !important; box-shadow: 0 2px 5px rgba(0,0,0,0.3) !important; display: block !important;';
            document.body.appendChild(statusDiv);
        }
        statusDiv.textContent = message;
        statusDiv.style.display = message ? 'block' : 'none';
    }

    function init() {
        console.log('Init called, readyState:', document.readyState);

        if (document.body) {
            createDownloadButton();
        } else {
            setTimeout(init, 100);
        }
    }

    await init();

})();
