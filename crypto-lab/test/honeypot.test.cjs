const { ethers } = require("ethers");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const { compileContract } = require("./compile.cjs");

describe("Honeypot", function () {
  async function deploy() {
    const { abi, bytecode } = compileContract(
      join(__dirname, "..", "scam-lab", "contracts", "Honeypot.sol"),
      "Honeypot"
    );
    const provider = new ethers.BrowserProvider(hre.network.provider);
    const owner = await provider.getSigner(0);
    const factory = new ethers.ContractFactory(abi, bytecode, owner);
    const token = await factory.deploy();
    await token.waitForDeployment();
    // turn trading on
    await (await token.setTrading(true)).wait();
    return { token, owner, provider };
  }

  it("lets the owner send tokens to a buyer", async function () {
    const { token, provider } = await deploy();
    const buyer = await provider.getSigner(1);
    const buyerAddr = await buyer.getAddress();
    const owner = await provider.getSigner(0);
    const ownerAddr = await owner.getAddress();

    await (await token.transfer(buyerAddr, ethers.parseUnits("500", 18))).wait();
    assert.equal(await token.balanceOf(buyerAddr), ethers.parseUnits("500", 18));
  });

  it("blocks a sell: transfer returns false and balance does not move", async function () {
    const { token, provider } = await deploy();
    const buyer = await provider.getSigner(1);
    const buyerAddr = await buyer.getAddress();
    const owner = await provider.getSigner(0);
    const ownerAddr = await owner.getAddress();

    await (await token.transfer(buyerAddr, ethers.parseUnits("500", 18))).wait();

    // whitelist the buyer so trading gate passes, but trap 2 still returns false
    // Actually Honeypot: non-whitelisted must have tradingEnabled and value<=maxTx; then returns false.
    // Buyer is not whitelisted, so sell should hit trap 2 and return false.
    const sellAmount = ethers.parseUnits("100", 18);
    const tokenAsBuyer = token.connect(buyer);
    const ret = await tokenAsBuyer.transfer.staticCall(ownerAddr, sellAmount);
    assert.equal(ret, false, "transfer must report false on sell");

    const before = await token.balanceOf(buyerAddr);
    const tx = await tokenAsBuyer.transfer(ownerAddr, sellAmount);
    const receipt = await tx.wait();
    assert.equal(receipt.status, 1, "tx status must be 1 (silent success)");
    assert.equal(await token.balanceOf(buyerAddr), before, "balance must not move");
  });

  it("reverts a sell above the cap", async function () {
    const { token, provider } = await deploy();
    const buyer = await provider.getSigner(1);
    const buyerAddr = await buyer.getAddress();
    const owner = await provider.getSigner(0);
    const ownerAddr = await owner.getAddress();

    await (await token.transfer(buyerAddr, ethers.parseUnits("500", 18))).wait();
    const tokenAsBuyer = token.connect(buyer);
    let threw = false;
    try {
      await tokenAsBuyer.transfer.staticCall(ownerAddr, ethers.parseUnits("1500", 18));
    } catch (e) {
      threw = true;
    }
    assert.equal(threw, true, "oversized sell must revert");
  });

  it("lets the owner freeze a buyer", async function () {
    const { token, provider } = await deploy();
    const buyer = await provider.getSigner(1);
    const buyerAddr = await buyer.getAddress();
    const owner = await provider.getSigner(0);
    const ownerAddr = await owner.getAddress();

    await (await token.transfer(buyerAddr, ethers.parseUnits("500", 18))).wait();
    await (await token.blacklist(buyerAddr)).wait();
    assert.equal(await token.isBlacklisted(buyerAddr), true);

    const tokenAsBuyer = token.connect(buyer);
    let threw = false;
    try {
      await tokenAsBuyer.transfer.staticCall(ownerAddr, ethers.parseUnits("1", 18));
    } catch (e) {
      threw = true;
    }
    assert.equal(threw, true, "frozen buyer cannot transfer");
  });

  it("lets the owner mint unlimited supply", async function () {
    const { token } = await deploy();
    const owner = await (new ethers.BrowserProvider(hre.network.provider)).getSigner(0);
    const ownerAddr = await owner.getAddress();
    const before = await token.totalSupply();
    await (await token.mint(ownerAddr, ethers.parseUnits("1000000", 18))).wait();
    assert.equal(await token.totalSupply(), before + ethers.parseUnits("1000000", 18));
  });
});