/**
 * 1bot.js — Deploy 5 tokens + AMM Factory + Create pairs + Verify all
 * Chain: Autheo Testnet (785)
 *
 * Usage: PRIVATE_KEY=0xKEY npx hardhat run 1bot.js --network autheo
 */
const hre = require("hardhat");
const fs = require("fs");

const TIMEOUT = 180_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let txCount = 0;
async function deploy(name, args = []) {
  txCount++;
  console.log(`\n[${txCount}] Deploying ${name}...`);
  const factory = await hre.ethers.getContractFactory(name);
  const contract = args.length ? await factory.deploy(...args) : await factory.deploy();
  const tx = contract.deploymentTransaction();
  console.log(`   tx: ${tx.hash}`);

  await Promise.race([
    contract.waitForDeployment(),
    new Promise((_, rej) => setTimeout(() => rej(new Error("TIMEOUT")), TIMEOUT)),
  ]);

  const addr = await contract.getAddress();
  console.log(`   ✅ ${name}: ${addr}`);
  await sleep(3000);
  return { contract, address: addr };
}

async function verify(address, args = []) {
  try {
    await hre.run("verify:verify", { address, constructorArguments: args });
    console.log(`   ✅ Verified: ${address}`);
  } catch (e) {
    console.log(`   ⚠️ Verify: ${e.message.slice(0, 100)}`);
  }
}

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("══════════════════════════════════════════");
  console.log("  🚀 AUTHEO AMM — DEPLOY & VERIFY");
  console.log("══════════════════════════════════════════");
  console.log(`Deployer: ${deployer.address}`);
  console.log(`Balance: ${hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer.address))} THEO`);

  // Load existing progress
  let addrs = {};
  if (fs.existsSync("deployed.json")) {
    addrs = JSON.parse(fs.readFileSync("deployed.json", "utf8"));
    console.log("\nResuming from:", addrs);
  }

  // ─── Deploy Tokens ───
  const tokens = ["WTHEO", "WUSDT", "WUSDC", "WBTC", "WETH"];
  for (const name of tokens) {
    if (!addrs[name]) {
      const { address } = await deploy(name);
      addrs[name] = address;
      fs.writeFileSync("deployed.json", JSON.stringify(addrs, null, 2));
    } else {
      console.log(`\n⏭️ ${name} already at ${addrs[name]}`);
    }
  }

  // ─── Deploy Factory ───
  if (!addrs.Factory) {
    const { address } = await deploy("AMMFactory");
    addrs.Factory = address;
    fs.writeFileSync("deployed.json", JSON.stringify(addrs, null, 2));
  } else {
    console.log(`\n⏭️ Factory already at ${addrs.Factory}`);
  }

  // ─── Create Pairs ───
  const factory = await hre.ethers.getContractAt("AMMFactory", addrs.Factory);
  const pairs = [
    ["WTHEO", "WUSDT"],
    ["WTHEO", "WUSDC"],
    ["WTHEO", "WETH"],
    ["WTHEO", "WBTC"],
  ];

  if (!addrs.Pairs) addrs.Pairs = {};

  for (const [a, b] of pairs) {
    const key = `${a}-${b}`;
    if (addrs.Pairs[key]) {
      console.log(`\n⏭️ Pair ${key} already at ${addrs.Pairs[key]}`);
      continue;
    }

    const existing = await factory.getPair(addrs[a], addrs[b]);
    if (existing !== "0x0000000000000000000000000000000000000000") {
      addrs.Pairs[key] = existing;
      console.log(`\n⏭️ Pair ${key} exists: ${existing}`);
    } else {
      txCount++;
      console.log(`\n[${txCount}] Creating pair ${key}...`);
      const tx = await factory.createPair(addrs[a], addrs[b]);
      console.log(`   tx: ${tx.hash}`);
      await tx.wait();
      const pairAddr = await factory.getPair(addrs[a], addrs[b]);
      addrs.Pairs[key] = pairAddr;
      console.log(`   ✅ Pair ${key}: ${pairAddr}`);
      await sleep(3000);
    }
    fs.writeFileSync("deployed.json", JSON.stringify(addrs, null, 2));
  }

  // ─── Verify All ───
  console.log("\n\n══════════════════════════════════════════");
  console.log("  🔍 VERIFYING CONTRACTS");
  console.log("══════════════════════════════════════════");

  for (const name of tokens) {
    console.log(`\nVerifying ${name}...`);
    await verify(addrs[name], []);
  }

  console.log("\nVerifying AMMFactory...");
  await verify(addrs.Factory, []);

  for (const [a, b] of pairs) {
    const key = `${a}-${b}`;
    const pairAddr = addrs.Pairs[key];
    // AMMPair constructor: (token0, token1) — sorted
    const t0 = addrs[a] < addrs[b] ? addrs[a] : addrs[b];
    const t1 = addrs[a] < addrs[b] ? addrs[b] : addrs[a];
    console.log(`\nVerifying Pair ${key}...`);
    await verify(pairAddr, [t0, t1]);
  }

  // ─── Summary ───
  console.log("\n\n══════════════════════════════════════════");
  console.log("  📋 DEPLOYMENT SUMMARY");
  console.log("══════════════════════════════════════════");
  for (const [k, v] of Object.entries(addrs)) {
    if (k === "Pairs") {
      for (const [pk, pv] of Object.entries(v)) {
        console.log(`  Pair ${pk}: ${pv}`);
      }
    } else {
      console.log(`  ${k}: ${v}`);
    }
  }
  console.log(`\n  Total TX: ${txCount}`);
  console.log("══════════════════════════════════════════");
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
