import { expect } from "chai";
import { ethers } from "hardhat";

describe("SmartEscrow - Full Property Transaction Flow", function () {
  let smartEscrow: any;
  let registry: any;
  let arbitrator: any;
  let buyer: any;
  let seller: any;
  let other: any;

  const requiredDocHash = ethers.constants.HashZero; // represents verified ACD

  beforeEach(async function () {
    [arbitrator, buyer, seller, other] = await ethers.getSigners();

    // Deploy AttestationRegistry with arbitrator as the attester
    const AttestationRegistry = await ethers.getContractFactory("AttestationRegistry");
    registry = await AttestationRegistry.deploy(arbitrator.address);
    await registry.deployed();

    // Deploy SmartEscrow
    const SmartEscrow = await ethers.getContractFactory("SmartEscrow");
    smartEscrow = await SmartEscrow.deploy(
      arbitrator.address,
      buyer.address,
      seller.address,
      registry.address,
      requiredDocHash
    );
    await smartEscrow.deployed();

    // Verify the document hash (simulates notary / IA validation of ACD)
    const messageHash = ethers.utils.solidityKeccak256(
      ["string", "bytes32"],
      ["PROPRIO_DOC_VERIFY", requiredDocHash]
    );
    const signature = await arbitrator.signMessage(ethers.utils.arrayify(messageHash));

    await registry.connect(arbitrator).verify(requiredDocHash, signature);
  });

  it("Should deploy with correct roles", async function () {
    expect(await smartEscrow.arbitrator()).to.equal(arbitrator.address);
    expect(await smartEscrow.giver()).to.equal(buyer.address);
    expect(await smartEscrow.beneficiary()).to.equal(seller.address);
  });

  it("Should allow buyer to deposit funds", async function () {
    const amount = ethers.utils.parseEther("2.5");

    await expect(
      smartEscrow.connect(buyer).deposit({ value: amount })
    )
      .to.emit(smartEscrow, "Deposited")
      .withArgs(buyer.address, amount);

    expect(await smartEscrow.deposit()).to.equal(amount);
  });

  it("Should allow seller to confirm receipt after deposit", async function () {
    const amount = ethers.utils.parseEther("1.0");
    await smartEscrow.connect(buyer).deposit({ value: amount });

    await expect(smartEscrow.connect(seller).confirmReceipt())
      .to.emit(smartEscrow, "Confirmed")
      .withArgs(seller.address);

    expect(await smartEscrow.isConfirmed()).to.equal(true);
  });

  it("Should allow arbitrator to release funds only when both conditions are met", async function () {
    const amount = ethers.utils.parseEther("3.0");
    await smartEscrow.connect(buyer).deposit({ value: amount });
    await smartEscrow.connect(seller).confirmReceipt();

    await expect(smartEscrow.connect(arbitrator).release())
      .to.emit(smartEscrow, "Released")
      .withArgs(seller.address, amount);

    expect(await smartEscrow.withdrawn()).to.equal(true);
  });

  it("Should prevent release if document is not verified", async function () {
    // Deploy a new escrow with a different (unverified) doc hash
    const unverifiedHash = ethers.utils.keccak256(ethers.utils.toUtf8Bytes("fake"));

    const SmartEscrow = await ethers.getContractFactory("SmartEscrow");
    const escrow2 = await SmartEscrow.deploy(
      arbitrator.address,
      buyer.address,
      seller.address,
      registry.address,
      unverifiedHash
    );
    await escrow2.deployed();

    const amount = ethers.utils.parseEther("1.0");
    await escrow2.connect(buyer).deposit({ value: amount });
    await escrow2.connect(seller).confirmReceipt();

    await expect(escrow2.connect(arbitrator).release()).to.be.revertedWithCustomError(
      escrow2,
      "DocNotVerified"
    );
  });

  it("Should allow arbitrator to refund if conditions are not met", async function () {
    const amount = ethers.utils.parseEther("1.5");
    await smartEscrow.connect(buyer).deposit({ value: amount });

    // Do NOT confirm receipt

    await expect(smartEscrow.connect(arbitrator).refund())
      .to.emit(smartEscrow, "Refunded")
      .withArgs(buyer.address, amount);

    expect(await smartEscrow.withdrawn()).to.equal(true);
  });

  it("Should prevent non-arbitrator from releasing or refunding", async function () {
    const amount = ethers.utils.parseEther("1.0");
    await smartEscrow.connect(buyer).deposit({ value: amount });
    await smartEscrow.connect(seller).confirmReceipt();

    await expect(smartEscrow.connect(other).release()).to.be.revertedWithCustomError(
      smartEscrow,
      "NotArbitrator"
    );

    await expect(smartEscrow.connect(buyer).refund()).to.be.revertedWithCustomError(
      smartEscrow,
      "NotArbitrator"
    );
  });

  it("Should prevent double deposit", async function () {
    await smartEscrow.connect(buyer).deposit({ value: ethers.utils.parseEther("1") });

    await expect(
      smartEscrow.connect(buyer).deposit({ value: ethers.utils.parseEther("1") })
    ).to.be.revertedWithCustomError(smartEscrow, "AlreadyDeposited");
  });

  it("Should expose canRelease view correctly", async function () {
    expect(await smartEscrow.canRelease()).to.equal(false);

    await smartEscrow.connect(buyer).deposit({ value: ethers.utils.parseEther("1") });
    expect(await smartEscrow.canRelease()).to.equal(false);

    await smartEscrow.connect(seller).confirmReceipt();
    expect(await smartEscrow.canRelease()).to.equal(true);
  });
});
