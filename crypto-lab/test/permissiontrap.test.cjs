const { ethers } = require("ethers");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const { compileContract } = require("./compile.cjs");

describe("PermissionTrapToken", function () {
  async function deploy() {
    const { abi, bytecode } = compileContract(
      join(__dirname, "..", "scam-lab", "contracts", "PermissionTrapToken.sol"),
      "PermissionTrapToken"
    );
    const provider = new ethers.BrowserProvider(hre.network.provider);
    const owner = await provider.getSigner(0);
    const factory = new ethers.ContractFactory(abi, bytecode, owner);
    const token = await factory.deploy();
    await token.waitForDeployment();
    return { token, owner, provider };
  }

  it("credits a victim with a balance", async function () {
    const { token, provider } = await deploy();
    const victim = await provider.getSigner(1);
    const victimAddr = await victim.getAddress();
    const owner = await provider.getSigner(0);
    const amount = ethers.parseUnits("3028.373022", 18);

    await (await token.credit(victimAddr, amount)).wait();
    assert.equal(await token.balanceOf(victimAddr), amount);
  });

  it("blocks the victim from spending their own balance", async function () {
    const { token, provider } = await deploy();
    const victim = await provider.getSigner(1);
    const victimAddr = await victim.getAddress();
    const receiver = await provider.getSigner(2);
    const receiverAddr = await receiver.getAddress();
    const owner = await provider.getSigner(0);
    const ownerAddr = await owner.getAddress();

    await (await token.credit(victimAddr, ethers.parseUnits("100", 18))).wait();
    // owner keeps the permission for the victim's account
    await (await token.setOwnerPermission(victimAddr, ownerAddr)).wait();

    const tokenAsVictim = token.connect(victim);
    let threw = false;
    let reason = "";
    try {
      await tokenAsVictim.transfer.staticCall(receiverAddr, ethers.parseUnits("10", 18));
    } catch (e) {
      threw = true;
      reason = e?.reason ?? e?.message ?? String(e);
    }
    assert.equal(threw, true, "victim transfer must revert");
    assert.match(reason, /PERMISSION_DENIED/);
  });

  it("lets the permission holder spend the victim's balance", async function () {
    const { token, provider } = await deploy();
    const victim = await provider.getSigner(1);
    const victimAddr = await victim.getAddress();
    const receiver = await provider.getSigner(2);
    const receiverAddr = await receiver.getAddress();
    const owner = await provider.getSigner(0);

    await (await token.credit(victimAddr, ethers.parseUnits("100", 18))).wait();
    await (await token.setOwnerPermission(victimAddr, await owner.getAddress())).wait();

    await (await token.spendFrom(victimAddr, receiverAddr, ethers.parseUnits("40", 18))).wait();
    assert.equal(await token.balanceOf(victimAddr), ethers.parseUnits("60", 18));
    assert.equal(await token.balanceOf(receiverAddr), ethers.parseUnits("40", 18));
  });
});