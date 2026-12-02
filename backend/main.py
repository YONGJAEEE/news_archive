import json
import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pymongo import MongoClient
from web3 import Web3
from dotenv import load_dotenv
from core import canonical_url, digest, crawl, content_hash, Unavailable

load_dotenv()
app=FastAPI(title='기사 보관소 API')
app.add_middleware(CORSMiddleware,allow_origins=['http://localhost:5173','http://127.0.0.1:5173'],allow_methods=['*'],allow_headers=['*'])
db=MongoClient(os.getenv('MONGO_URI','mongodb://127.0.0.1:27017'),serverSelectionTimeoutMS=3000).article_vault
lock=threading.Lock()
def now(): return datetime.now(timezone.utc).isoformat()
def chain():
    config=json.loads((Path(__file__).resolve().parents[1]/'deployment.json').read_text())
    w=Web3(Web3.HTTPProvider(os.getenv('RPC_URL','http://127.0.0.1:8545')))
    return w,w.eth.contract(address=config['address'],abi=config['abi']),config
def article(id):
    a=db.articles.find_one({'_id':id})
    if not a: raise HTTPException(404,'기사를 찾을 수 없습니다.')
    return a
def recorder_account(w):
    key=os.getenv('RECORDER_PRIVATE_KEY','').strip()
    if not key:
        raise HTTPException(503,'서버 기록 지갑 개인키가 없습니다. backend/.env의 RECORDER_PRIVATE_KEY를 설정하세요.')
    try:
        return w.eth.account.from_key(key)
    except (ValueError,TypeError):
        raise HTTPException(503,'RECORDER_PRIVATE_KEY가 올바르지 않습니다. Hardhat Account #0의 0x로 시작하는 64자리 개인키를 입력하세요.')
class Prepare(BaseModel): url:str
class Confirm(BaseModel): txHash:str

@app.get('/api/config')
def config():
    try: return chain()[2]
    except Exception: raise HTTPException(503,'로컬 컨트랙트를 먼저 배포하세요.')

@app.get('/api/articles')
def articles(q:str='',publisher:str='',date:str=''):
    data=list(db.articles.find({'confirmed':True}).sort('createdAt',-1))
    return [a for a in data if q.lower() in a['title'].lower() and publisher.lower() in a['publisher'].lower() and (not date or a['createdAt'].startswith(date))]

@app.post('/api/prepare')
def prepare(body:Prepare):
    try:
        url=canonical_url(body.url); id=digest(url)
        existing=db.articles.find_one({'_id':id,'confirmed':True})
        if existing: return {'existing':True,'article':existing}
        data=crawl(url)
        a={'_id':id,'url':url,**data,'createdAt':now(),'hash':content_hash(data['title'],data['content'])}
        token=uuid4().hex
        db.previews.insert_one({'_id':token,'article':a})
        return {'existing':False,'token':token,'article':a}
    except Exception as e: raise HTTPException(400,str(e))

@app.post('/api/confirm/{token}')
def confirm(token:str,body:Confirm):
    preview=db.previews.find_one({'_id':token})
    if not preview: raise HTTPException(404,'미리보기를 다시 생성하세요.')
    a=preview['article']; w,c,_=chain()
    try:
        receipt=w.eth.get_transaction_receipt(body.txHash)
        events=c.events.ArticleRegistered().process_receipt(receipt)
        event=next(e for e in events if e['address'].lower()==c.address.lower() and Web3.to_hex(e['args']['articleId'])==a['_id'] and Web3.to_hex(e['args']['contentHash'])==a['hash'])
        if receipt.status!=1: raise ValueError()
    except Exception: raise HTTPException(409,'해당 수집본의 등록 트랜잭션이 확인되지 않았습니다.')
    v={**a,'status':'ORIGINAL','txHash':body.txHash,'collectedAt':a['createdAt'],'version':0}
    db.articles.update_one({'_id':a['_id']},{'$setOnInsert':{**a,'confirmed':True,'registrants':[event['args']['registrant']],'versions':[v],'status':'ORIGINAL'}},upsert=True)
    return article(a['_id'])

@app.post('/api/articles/{id}/join')
def join(id:str,body:Confirm):
    article(id); w,c,_=chain()
    try:
        r=w.eth.get_transaction_receipt(body.txHash)
        e=next(e for e in c.events.RegistrantAdded().process_receipt(r) if e['address'].lower()==c.address.lower() and Web3.to_hex(e['args']['articleId'])==id)
        if r.status!=1: raise ValueError()
    except Exception: raise HTTPException(409,'추가 등록 트랜잭션을 확인하지 못했습니다.')
    db.articles.update_one({'_id':id},{'$addToSet':{'registrants':e['args']['registrant']}})
    return article(id)

@app.get('/api/articles/{id}')
def detail(id:str): return article(id)

@app.get('/api/articles/{id}/verify/{version}')
def verify(id:str,version:int):
    a=article(id)
    if version<0 or version>=len(a['versions']): raise HTTPException(404,'버전이 없습니다.')
    v=a['versions'][version]; h=content_hash(v['title'],v['content']); _,c,_=chain()
    return {'matches':c.functions.verifyVersion(id,version,h).call(),'computedHash':h,'onChainHash':Web3.to_hex(c.functions.getVersion(id,version).call()[0])}

@app.post('/api/articles/{id}/check')
def check(id:str):
    with lock:
        a=article(id); last=a['versions'][-1]
        try:
            data=crawl(a['url']); h=content_hash(data['title'],data['content'])
            status='RESTORED' if last['status']=='UNAVAILABLE' else 'MODIFIED'
            if h==last['hash'] and status!='RESTORED': return {'message':'변경 사항이 없습니다.'}
        except Unavailable:
            try: crawl(a['url'])
            except Unavailable: pass
            else: return {'message':'일시적 접근 오류로 다음 검사에서 다시 확인합니다.'}
            if last['status']=='UNAVAILABLE': return {'message':'계속 접근 불가 상태입니다.'}
            data={k:last[k] for k in ('title','content','publisher')}; h=last['hash']; status='UNAVAILABLE'
        except Exception as e: raise HTTPException(502,f'수집 실패: {e}')
        w,c,_=chain(); account=recorder_account(w)
        n=len(a['versions']); v={**data,'hash':h,'status':status,'version':n,'collectedAt':now()}
        pending=db.pending.find_one({'_id':id})
        if pending:
            tx=pending['tx']; v=pending['version']
        else:
            txdata=c.functions.recordVersion(id,n,h,{'MODIFIED':1,'UNAVAILABLE':2,'RESTORED':3}[status]).build_transaction({'from':account.address,'nonce':w.eth.get_transaction_count(account.address,'pending')})
            signed=account.sign_transaction(txdata)
            tx=Web3.to_hex(Web3.keccak(signed.raw_transaction))
            db.pending.insert_one({'_id':id,'tx':tx,'version':v,'raw':Web3.to_hex(signed.raw_transaction)})
        pending=db.pending.find_one({'_id':id})
        try: w.eth.send_raw_transaction(pending['raw'])
        except ValueError: pass
        receipt=w.eth.wait_for_transaction_receipt(tx,timeout=60)
        if receipt.status!=1:
            db.pending.delete_one({'_id':id}); raise HTTPException(409,'변경 기록 거래가 실패했습니다. 다시 검사하세요.')
        v['txHash']=tx
        db.articles.update_one({'_id':id,'versions':{'$size':n}},{'$push':{'versions':v},'$set':{'status':v['status'],'title':v['title'],'content':v['content'],'hash':v['hash']}})
        db.pending.delete_one({'_id':id})
        return {'message':'새 변경 이력을 기록했습니다.'}
