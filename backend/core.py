import hashlib
import ipaddress
import json
import socket
import unicodedata
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
import httpx
import trafilatura

def canonical_url(url):
    p = urlsplit(url.strip())
    if p.scheme not in ('http', 'https') or not p.hostname or p.username or p.password:
        raise ValueError('올바른 HTTP 기사 URL을 입력하세요.')
    query = [(k,v) for k,v in parse_qsl(p.query, keep_blank_values=True) if not k.lower().startswith('utm_') and k not in ('fbclid','gclid')]
    return urlunsplit((p.scheme, p.netloc.lower(), p.path or '/', urlencode(sorted(query)), ''))

def digest(value):
    return '0x' + hashlib.sha256(value.encode('utf-8')).hexdigest()

def normalized(title, content):
    clean = lambda s: '\n'.join(' '.join(line.split()) for line in unicodedata.normalize('NFC',s).splitlines() if line.strip())
    return {'title':clean(title), 'content':clean(content)}

def content_hash(title, content):
    return digest(json.dumps(normalized(title,content),ensure_ascii=False,sort_keys=True,separators=(',',':')))

class Unavailable(Exception): pass

def crawl(url):
    # Validate each redirect destination, never accept private network targets.
    with httpx.Client(timeout=20, follow_redirects=False, trust_env=False) as client:
        for _ in range(6):
            p=urlsplit(url)
            if p.scheme not in ('http','https') or p.port not in (None,80,443):
                raise ValueError('지원하지 않는 주소입니다.')
            addresses=socket.getaddrinfo(p.hostname,p.port or (443 if p.scheme=='https' else 80))
            if any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
                raise ValueError('공개 인터넷 기사 주소만 수집할 수 있습니다.')
            with client.stream('GET',url,headers={'User-Agent':'ArticleVault-Prototype/1.0'}) as r:
                if r.is_redirect:
                    url=str(r.url.join(r.headers['location'])); continue
                if r.status_code in (404,410): raise Unavailable(str(r.status_code))
                r.raise_for_status()
                data=bytearray()
                for chunk in r.iter_bytes():
                    data.extend(chunk)
                    if len(data)>5_000_000: raise ValueError('기사 페이지가 너무 큽니다.')
            result=trafilatura.bare_extraction(bytes(data),include_comments=False,include_tables=True,with_metadata=True)
            if not result or not result.text or not result.title:
                raise ValueError('기사 제목 또는 본문을 추출하지 못했습니다. 다른 기사 URL을 사용하세요.')
            return {**normalized(result.title,result.text),'publisher':result.sitename or p.hostname,'sourceUrl':url}
    raise ValueError('리다이렉트가 너무 많습니다.')
