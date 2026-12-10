const { ethers } = require("ethers");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const { compileContract } = require("./compile.cjs");

describe("MyFunToken", function () {
  async function deploy(initialSupply) {
    const { abi, bytecode } = compileContract(
      join(__dirname, "..", "token", "MyFunToken.sol"),
      "MyFunToken"
    );
    const provider = new ethers.BrowserProvider(hre.network.provider);
    const owner = await provider.getSigner(0);
    const factory = new ethers.ContractFactory(abi, bytecode, owner);
    const token = await factory.deploy(initialSupply ?? 1000000);
    await token.waitForDeployment();
    return { token, owner, provider };
  }

  it("transfers tokens from one account to another", async function () {
    const { token, provider } = await deploy();
    const recipient = await provider.getSigner(1);
    const recipientAddr = await recipient.getAddress();
    const ownerAddr = await (await provider.getSigner(0)).getAddress();
    const amount = ethers.parseUnits("100", 18);

    const before = await token.balanceOf(recipientAddr);
    await (await token.transfer(recipientAddr, amount)).wait();

    assert.equal(await token.balanceOf(recipientAddr), before + amount);
    assert.equal(await token.balanceOf(ownerAddr), ethers.parseUnits("999900", 18));
  });

  it("lets the owner mint new tokens", async function () {
    const { token, provider } = await deploy();
    const recipient = await provider.getSigner(1);
    const recipientAddr = await recipient.getAddress();
    const mintAmount = ethers.parseUnits("50", 18);

    await (await token.mint(recipientAddr, mintAmount)).wait();

    assert.equal(await token.balanceOf(recipientAddr), mintAmount);
    assert.equal(await token.totalSupply(), ethers.parseUnits("1000050", 18));
  });

  it("blocks mint from a non-owner", async function () {
    const { token, provider } = await deploy();
    const attacker = await provider.getSigner(1);
    const attackerAddr = await attacker.getAddress();
    let threw = false;
    try {
      await (await token.connect(attacker).mint(attackerAddr, ethers.parseUnits("1", 18))).wait();
    } catch (e) {
      threw = true;
    }
    assert.equal(threw, true, "non-owner mint must revert");
  });

  it("approves and moves tokens with transferFrom", async function () {
    const { token, provider } = await deploy();
    const owner = await provider.getSigner(0);
    const spender = await provider.getSigner(1);
    const receiver = await provider.getSigner(2);
    const ownerAddr = await owner.getAddress();
    const spenderAddr = await spender.getAddress();
    const receiverAddr = await receiver.getAddress();
    const amount = ethers.parseUnits("10", 18);

    await (await token.approve(spenderAddr, amount)).wait();
    assert.equal(await token.allowance(ownerAddr, spenderAddr), amount);

    await (await token.connect(spender).transferFrom(ownerAddr, receiverAddr, amount)).wait();
    assert.equal(await token.balanceOf(receiverAddr), amount);
  });
});