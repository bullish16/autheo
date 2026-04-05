/**
 * 2bot.js — Add Liquidity, Swap, Swap Back 80%, Remove Liquidity
 * Chain: Autheo Testnet (785)
 *
 * Usage: PRIVATE_KEY=0xKEY npx hardhat run 2bot.js --network autheo
 */
const hre = require("hardhat");
const fs = require("fs");

// ── Config ──
const REPEAT       = 5;
const MIN_DELAY_MS = 7000;
const MAX_DELAY_MS = 20000;

// Liquidity amounts per add
const LIQ_WTHEO = hre.ethers.parseEther("10000");  // 10k WTHEO per add
const LIQ_OTHER = hre.ethers.parseEther("10000");  // 10k other token per add

// Swap amount
const SWAP_AMOUNT = hre.ethers.parseEther("500");   // 500 per swap

// ── Helpers ──
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (wei) => parseFloat(hre.ethers.formatEther(wei)).toLocaleString(undefined, { maximumFractionDigits: 4 });

function randomDelay() {
  return MIN_DELAY_MS + Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS));
}

async function waitDelay() {
  const d = randomDelay();
  console.log(`  ⏸️ ${(d / 1000).toFixed(1)}s...`);
  await sleep(d);
}

let txCount = 0;
async function sendTx(txPromise, label) {
  txCount++;
  const tx = await txPromise;
  console.log(`  [TX #${txCount}] ${label}`);
  console.log(`    hash: ${tx.hash}`);
  const r = await tx.wait();
  console.log(`    ✅ block ${r.blockNumber} (gas: ${r.gasUsed})`);
  return r;
}

const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function approve(address, uint256) returns (bool)",
  "function allowance(address, address) view returns (uint256)",
  "function symbol() view returns (string)",
];

const PAIR_ABI = [
  "function addLiquidity(uint256, uint256) returns (uint256)",
  "function removeLiquidity(uint256) returns (uint256, uint256)",
  "function swap(address, uint256, uint256) returns (uint256)",
  "function getAmountOut(address, uint256) view returns (uint256)",
  "function getReserves() view returns (uint256, uint256)",
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function balanceOf(address) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function reserve0() view returns (uint256)",
  "function reserve1() view returns (uint256)",
];

// ── Approve helper ──
async function approveIfNeeded(token, symbol, spender, owner) {
  const allowance = await token.allowance(owner, spender);
  if (allowance > hre.ethers.parseEther("99999999")) return;
  console.log(`  🔓 Approving ${symbol}...`);
  await sendTx(token.approve(spender, hre.ethers.MaxUint256), `Approve ${symbol}`);
  await waitDelay();
}

// ═══════════════════════════════════════
// ADD LIQUIDITY
// ═══════════════════════════════════════
async function addLiquidity(pair, pairAddr, pairName, wtheo, wtheoAddr, other, otherAddr, otherSymbol, signer) {
  console.log(`\n═══ ADD LIQUIDITY ${pairName} × ${REPEAT} ═══`);

  await approveIfNeeded(wtheo, "WTHEO", pairAddr, signer.address);
  await approveIfNeeded(other, otherSymbol, pairAddr, signer.address);

  for (let i = 1; i <= REPEAT; i++) {
    try {
      await sendTx(
        pair.addLiquidity(LIQ_WTHEO, LIQ_OTHER),
        `Add Liq #${i} — ${fmt(LIQ_WTHEO)} WTHEO + ${fmt(LIQ_OTHER)} ${otherSymbol}`
      );
    } catch (e) {
      console.log(`  ❌ Add Liq #${i}: ${e.shortMessage || e.message}`);
    }
    if (i < REPEAT) await waitDelay();
  }

  const [r0, r1] = await pair.getReserves();
  console.log(`  📊 Reserves: ${fmt(r0)} / ${fmt(r1)}`);
}

// ═══════════════════════════════════════
// SWAP WTHEO → Other
// ═══════════════════════════════════════
async function swapForward(pair, pairAddr, pairName, wtheoAddr, otherSymbol, signer) {
  console.log(`\n═══ SWAP WTHEO → ${otherSymbol} × ${REPEAT} ═══`);

  for (let i = 1; i <= REPEAT; i++) {
    try {
      const expectedOut = await pair.getAmountOut(wtheoAddr, SWAP_AMOUNT);
      await sendTx(
        pair.swap(wtheoAddr, SWAP_AMOUNT, 0),
        `Swap #${i} — ${fmt(SWAP_AMOUNT)} WTHEO → ~${fmt(expectedOut)} ${otherSymbol}`
      );
    } catch (e) {
      console.log(`  ❌ Swap #${i}: ${e.shortMessage || e.message}`);
    }
    if (i < REPEAT) await waitDelay();
  }
}

// ═══════════════════════════════════════
// SWAP BACK 80%: Other → WTHEO
// ═══════════════════════════════════════
async function swapBack(pair, pairAddr, pairName, other, otherAddr, otherSymbol, signer) {
  console.log(`\n═══ SWAP BACK 80% ${otherSymbol} → WTHEO × ${REPEAT} ═══`);

  // Get current balance of other token
  const totalBal = await other.balanceOf(signer.address);
  // 80% split over 5 swaps
  const swapAmt = (totalBal * 80n / 100n) / BigInt(REPEAT);

  if (swapAmt === 0n) {
    console.log(`  ⚠️ No ${otherSymbol} to swap back`);
    return;
  }

  await approveIfNeeded(other, otherSymbol, pairAddr, signer.address);

  for (let i = 1; i <= REPEAT; i++) {
    try {
      const bal = await other.balanceOf(signer.address);
      const amt = i === REPEAT ? (bal * 80n / 100n) : swapAmt;
      if (amt === 0n) { console.log(`  ⚠️ No balance`); break; }

      const expectedOut = await pair.getAmountOut(otherAddr, amt);
      await sendTx(
        pair.swap(otherAddr, amt, 0),
        `Swap Back #${i} — ${fmt(amt)} ${otherSymbol} → ~${fmt(expectedOut)} WTHEO`
      );
    } catch (e) {
      console.log(`  ❌ Swap Back #${i}: ${e.shortMessage || e.message}`);
    }
    if (i < REPEAT) await waitDelay();
  }
}

// ═══════════════════════════════════════
// REMOVE ALL LIQUIDITY
// ═══════════════════════════════════════
async function removeAllLiquidity(pair, pairAddr, pairName, signer) {
  console.log(`\n═══ REMOVE LIQUIDITY ${pairName} ═══`);

  const lpBal = await pair.balanceOf(signer.address);
  if (lpBal === 0n) {
    console.log(`  ⚠️ No LP tokens for ${pairName}`);
    return;
  }

  console.log(`  LP balance: ${fmt(lpBal)}`);
  try {
    await sendTx(
      pair.removeLiquidity(lpBal),
      `Remove all LP — ${fmt(lpBal)} ${pairName}`
    );
  } catch (e) {
    console.log(`  ❌ Remove: ${e.shortMessage || e.message}`);
  }
}

// ═══════════════════════════════════════
// MAIN
// ═══════════════════════════════════════
async function main() {
  console.log("══════════════════════════════════════════");
  console.log("  ⚡ AUTHEO AMM TRADING BOT");
  console.log("══════════════════════════════════════════");

  if (!fs.existsSync("deployed.json")) {
    console.error("❌ Run 1bot.js first to deploy contracts!");
    process.exit(1);
  }
  const addrs = JSON.parse(fs.readFileSync("deployed.json", "utf8"));

  const [signer] = await hre.ethers.getSigners();
  const bal = await hre.ethers.provider.getBalance(signer.address);
  console.log(`\n👛 ${signer.address}`);
  console.log(`💰 ${fmt(bal)} THEO`);

  // Token contracts
  const wtheo = new hre.ethers.Contract(addrs.WTHEO, ERC20_ABI, signer);
  const wusdt = new hre.ethers.Contract(addrs.WUSDT, ERC20_ABI, signer);
  const wusdc = new hre.ethers.Contract(addrs.WUSDC, ERC20_ABI, signer);
  const wbtc  = new hre.ethers.Contract(addrs.WBTC, ERC20_ABI, signer);
  const weth  = new hre.ethers.Contract(addrs.WETH, ERC20_ABI, signer);

  // Show balances
  for (const [sym, c] of [["WTHEO", wtheo], ["WUSDT", wusdt], ["WUSDC", wusdc], ["WBTC", wbtc], ["WETH", weth]]) {
    console.log(`   ${sym}: ${fmt(await c.balanceOf(signer.address))}`);
  }

  // Pair contracts
  const pairs = {
    "WTHEO-WUSDT": { pair: new hre.ethers.Contract(addrs.Pairs["WTHEO-WUSDT"], PAIR_ABI, signer), other: wusdt, otherAddr: addrs.WUSDT, sym: "WUSDT" },
    "WTHEO-WUSDC": { pair: new hre.ethers.Contract(addrs.Pairs["WTHEO-WUSDC"], PAIR_ABI, signer), other: wusdc, otherAddr: addrs.WUSDC, sym: "WUSDC" },
    "WTHEO-WETH":  { pair: new hre.ethers.Contract(addrs.Pairs["WTHEO-WETH"], PAIR_ABI, signer),  other: weth,  otherAddr: addrs.WETH,  sym: "WETH" },
    "WTHEO-WBTC":  { pair: new hre.ethers.Contract(addrs.Pairs["WTHEO-WBTC"], PAIR_ABI, signer),  other: wbtc,  otherAddr: addrs.WBTC,  sym: "WBTC" },
  };

  // ────────────────────────────────────
  // STEP 1: ADD LIQUIDITY (all pairs)
  // ────────────────────────────────────
  console.log("\n\n╔══════════════════════════════════════╗");
  console.log("║  STEP 1: ADD LIQUIDITY               ║");
  console.log("╚══════════════════════════════════════╝");

  for (const [name, p] of Object.entries(pairs)) {
    await addLiquidity(p.pair, addrs.Pairs[name], name, wtheo, addrs.WTHEO, p.other, p.otherAddr, p.sym, signer);
    await waitDelay();
  }

  // ────────────────────────────────────
  // STEP 2: SWAP WTHEO → Others
  // ────────────────────────────────────
  console.log("\n\n╔══════════════════════════════════════╗");
  console.log("║  STEP 2: SWAP WTHEO → TOKENS         ║");
  console.log("╚══════════════════════════════════════╝");

  for (const [name, p] of Object.entries(pairs)) {
    await swapForward(p.pair, addrs.Pairs[name], name, addrs.WTHEO, p.sym, signer);
    await waitDelay();
  }

  // ────────────────────────────────────
  // STEP 3: SWAP BACK 80% Others → WTHEO
  // ────────────────────────────────────
  console.log("\n\n╔══════════════════════════════════════╗");
  console.log("║  STEP 3: SWAP BACK 80% → WTHEO       ║");
  console.log("╚══════════════════════════════════════╝");

  for (const [name, p] of Object.entries(pairs)) {
    await swapBack(p.pair, addrs.Pairs[name], name, p.other, p.otherAddr, p.sym, signer);
    await waitDelay();
  }

  // ────────────────────────────────────
  // STEP 4: REMOVE ALL LIQUIDITY
  // ────────────────────────────────────
  console.log("\n\n╔══════════════════════════════════════╗");
  console.log("║  STEP 4: REMOVE ALL LIQUIDITY        ║");
  console.log("╚══════════════════════════════════════╝");

  for (const [name, p] of Object.entries(pairs)) {
    await removeAllLiquidity(p.pair, addrs.Pairs[name], name, signer);
    await waitDelay();
  }

  // ── Summary ──
  const finalBal = await hre.ethers.provider.getBalance(signer.address);
  console.log("\n\n══════════════════════════════════════════");
  console.log(`  ✅ DONE — Total TX: ${txCount}`);
  console.log(`  💰 THEO: ${fmt(finalBal)}`);
  console.log(`  ⛽ Gas: ~${fmt(bal - finalBal)} THEO`);
  console.log("══════════════════════════════════════════");
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
