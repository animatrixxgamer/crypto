const { ethers } = require("ethers");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const { compileContract } = require("./compile.cjs");

describe("VanishingToken", function () {
  async function deploy() {
    const { abi, bytecode } = compileContract(
      join(__dirname, "..", "scam-lab", "contracts", "VanishingToken.sol"),
      "VanishingToken"
    );
    const provider = new ethers.BrowserProvider(hre.network.provider);
    const owner = await provider.getSigner(0);
    const factory = new ethers.ContractFactory(abi, bytecode, owner);
    const token = await factory.deploy();
    await token.waitForDeployment();
    return { token, owner, provider };
  }

  it("flashes a balance to a target address", async function () {
    const { token, provider } = await deploy();
    const target = await provider.getSigner(1);
    const targetAddr = await target.getAddress();
    const amount = ethers.parseUnits("3000", 18);

    await (await token.flash(targetAddr, amount)).wait();
    assert.equal(await token.balanceOf(targetAddr), amount);
    assert.equal(await token.totalSupply(), amount);
  });

  it("vanishes the balance on unflash", async function () {
    const { token, provider } = await deploy();
    const target = await provider.getSigner(1);
    const targetAddr = await target.getAddress();
    const amount = ethers.parseUnits("3000", 18);

    await (await token.flash(targetAddr, amount)).wait();
    await (await token.unflash(targetAddr)).wait();

    assert.equal(await token.balanceOf(targetAddr), 0n);
    assert.equal(await token.totalSupply(), 0n);
  });

  it("blocks flash from a non-owner", async function () {
    const { token, provider } = await deploy();
    const attacker = await provider.getSigner(1);
    const target = await provider.getSigner(2);
    const targetAddr = await target.getAddress();
    let threw = false;
    try {
      await (await token.connect(attacker).flash(targetAddr, ethers.parseUnits("1", 18))).wait();
    } catch (e) {
      threw = true;
    }
    assert.equal(threw, true, "non-owner cannot flash");
  });
});