import mongomock
from fastapi.testclient import TestClient
import main
from core import canonical_url,content_hash,crawl
import pytest

def test_hash():
    assert content_hash('제목','본문  내용\n\n두번째')==content_hash('제목','본문 내용\n두번째')
    assert content_hash('제목','본문')!=content_hash('수정','본문')

def test_urls():
    assert canonical_url('https://example.com/a?utm_source=x&id=1#foo')=='https://example.com/a?id=1'
    with pytest.raises(ValueError): canonical_url('file:///etc/passwd')
    with pytest.raises(ValueError): crawl('http://127.0.0.1/')

def test_preview_and_public_list(monkeypatch):
    monkeypatch.setattr(main,'db',mongomock.MongoClient().test)
    monkeypatch.setattr(main,'crawl',lambda url:{'title':'기사 제목','content':'기사 전체 본문','publisher':'테스트 언론사'})
    client=TestClient(main.app)
    r=client.post('/api/prepare',json={'url':'https://example.com/news'}).json()
    assert r['article']['title']=='기사 제목'
    assert client.get('/api/articles').json()==[]
    a=r['article'];a.update(confirmed=True,registrants=[],versions=[])
    main.db.articles.insert_one(a)
    assert client.post('/api/prepare',json={'url':'https://example.com/news?utm_source=x'}).json()['existing']
    assert len(client.get('/api/articles?q=제목').json())==1
