const assert = require('node:assert/strict');
const {ethers} = require('hardhat');
describe('ArticleVault',function(){it('public registration, joining, immutable versions and writer authorization',async function(){
 const [owner,user,other]=await ethers.getSigners(); const c=await(await ethers.getContractFactory('ArticleVault')).deploy();
 const id=ethers.id('url'), hash=ethers.id('body'), next=ethers.id('edited');
 await c.connect(user).registerArticle(id,hash); await c.connect(other).addRegistrant(id);
 assert.equal(await c.registrants(id,other.address),true);
 await assert.rejects(c.connect(other).recordVersion(id,1,next,1));
 await assert.rejects(c.registerArticle(id,hash));
 await c.recordVersion(id,1,next,1); await c.recordVersion(id,2,next,2); await c.recordVersion(id,3,next,3);
 assert.equal(await c.verifyVersion(id,0,hash),true); assert.equal(await c.getVersionCount(id),4n);
 await assert.rejects(c.recordVersion(id,1,hash,1));
});});
