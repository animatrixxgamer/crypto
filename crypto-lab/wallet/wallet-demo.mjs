#!/usr/bin/env node
/**
 * wallet-demo.mjs — the core of every self-custodial wallet, in one file.
 *
 *   entropy -> BIP-39 mnemonic -> BIP-32/44 derivation -> secp256k1 key
 *           -> address -> sign -> verify
 *
 * Runs fully offline. No network, no RPC, no funds. TESTNET / DEMO ONLY.
 */
import { ethers } from "ethers";

const line = (s = "") => console.log(s);
const rule = () => line("─".repeat(64));

line("");
rule();
line("  WALLET DEMO — TESTNET / EDUCATIONAL — NO REAL VALUE");
line("  Nothing here touches a network. No real funds are involved.");
rule();

// 1. Entropy -> mnemonic (BIP-39). 12 words = 128 bits of entropy.
const wallet = ethers.Wallet.createRandom();
line("\n[1] New wallet");
line(`    mnemonic : ${wallet.mnemonic.phrase}`);
line(`    address  : ${wallet.address}`);
line(`    path     : ${wallet.path}`);

// 2. One seed -> many accounts (BIP-44). This is why a wallet "has" many addresses.
line("\n[2] Derive accounts from the SAME seed (m/44'/60'/0'/0/i)");
const root = ethers.HDNodeWallet.fromPhrase(wallet.mnemonic.phrase, "", "m");
const accounts = [0, 1, 2].map((i) => {
  const node = root.derivePath(`m/44'/60'/0'/0/${i}`);
  line(`    #${i}  ${node.address}`);
  return node;
});

// 3. Restore: same words -> same wallet. Lose the words -> lose everything.
line("\n[3] Restore from mnemonic (deterministic)");
const restored = ethers.Wallet.fromPhrase(wallet.mnemonic.phrase);
line(`    derived  : ${restored.address}`);
line(`    matches  : ${restored.address === wallet.address ? "YES" : "NO"}`);

// 4. Sign offline, then verify with only the public address.
line("\n[4] Sign a message offline, verify with the address only");
const message = "crypto-lab demo signature";
const signature = await wallet.signMessage(message);
line(`    message   : ${message}`);
line(`    signature : ${signature.slice(0, 42)}…`);
const recovered = ethers.verifyMessage(message, signature);
line(`    recovered : ${recovered}`);
line(`    valid     : ${recovered === wallet.address ? "YES" : "NO"}`);

// 5. Show that a modified message fails verification.
line("\n[5] Tamper with the message (this is the whole point of signing)");
const tampered = ethers.verifyMessage(message + "!", signature);
line(`    recovered : ${tampered}`);
line(`    valid     : ${tampered === wallet.address ? "YES" : "NO  <-- rejected"}`);

// 6. What a wallet actually stores. The private key is the wallet.
line("\n[6] What a wallet really holds (never print this in a real app)");
line(`    private key: ${wallet.privateKey.slice(0, 10)}…${wallet.privateKey.slice(-6)}`);
line("    Anyone with these 12 words owns the funds. There is no password reset.");

line("");
rule();
line("  Done. Nothing was broadcast. This wallet holds no real money.");
rule();
line("");
