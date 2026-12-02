import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserProvider, Contract } from 'ethers';
import { diffWords } from 'diff';
import './style.css';

declare global {
  interface Window {
    ethereum?: any;
  }
}

type Page = 'home' | 'upload' | 'detail';

type Version = {
  title: string;
  content: string;
  hash: string;
  status: string;
  collectedAt: string;
  txHash: string;
};

type Article = {
  _id: string;
  url: string;
  title: string;
  content: string;
  publisher: string;
  createdAt: string;
  hash: string;
  status: string;
  registrants: string[];
  versions: Version[];
};

type Preview = {
  existing: boolean;
  token?: string;
  article: Pick<Article, '_id' | 'title' | 'content' | 'publisher' | 'hash'>;
};

const labels: Record<string, string> = {
  ORIGINAL: '최초 수집',
  MODIFIED: '내용 변경',
  UNAVAILABLE: '접근 불가',
  RESTORED: '접근 복구',
};

const shortenAddress = (address: string) =>
  `${address.slice(0, 8)}…${address.slice(-6)}`;

async function api(path: string, body?: unknown) {
  const response = await fetch(
    `/api${path}`,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : undefined,
  );

  const raw = await response.text();
  let data: any;

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw Error(`서버 오류 (${response.status}): ${raw.slice(0, 160)}`);
  }

  if (!response.ok) {
    throw Error(
      typeof data.detail === 'string'
        ? data.detail
        : '요청을 처리하지 못했습니다.',
    );
  }

  return data;
}

type HeaderProps = {
  busy: boolean;
  wallet: string;
  onHome: () => void;
  onUpload: () => void;
  onConnect: () => void;
};

function Header({ busy, wallet, onHome, onUpload, onConnect }: HeaderProps) {
  return (
    <header>
      <a className="brand" href="#" onClick={onHome}>
        ▣ 기사 보관소
      </a>
      <nav>
        <button className="link" onClick={onHome}>
          기사 목록
        </button>
        <button className="link" onClick={onUpload}>
          기사 등록
        </button>
      </nav>
      <button disabled={busy} onClick={onConnect}>
        {wallet ? shortenAddress(wallet) : '지갑 연결'}
      </button>
    </header>
  );
}

type HomePageProps = {
  articles: Article[];
  query: string;
  publisher: string;
  date: string;
  onQueryChange: (value: string) => void;
  onPublisherChange: (value: string) => void;
  onDateChange: (value: string) => void;
  onOpenArticle: (id: string) => void;
  onNewArticle: () => void;
};

function HomePage({
  articles,
  query,
  publisher,
  date,
  onQueryChange,
  onPublisherChange,
  onDateChange,
  onOpenArticle,
  onNewArticle,
}: HomePageProps) {
  const filteredArticles = articles.filter(
    (article) =>
      article.title.toLowerCase().includes(query.toLowerCase()) &&
      article.publisher.toLowerCase().includes(publisher.toLowerCase()) &&
      (!date || article.createdAt.startsWith(date)),
  );

  return (
    <>
      <section className="heading">
        <div>
          <span className="eyebrow">시민이 보존하는 뉴스 기록</span>
          <h1>기록은 남고, 변화는 보입니다.</h1>
          <p>
            기사 원문과 변경 이력을 보관하고 블록체인 기록으로 일치 여부를
            확인하세요.
          </p>
        </div>
        <button onClick={onNewArticle}>새 기사 보관하기</button>
      </section>

      <div className="filters">
        <label>
          제목 검색
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="찾고 싶은 기사 제목"
          />
        </label>
        <label>
          언론사
          <input
            value={publisher}
            onChange={(event) => onPublisherChange(event.target.value)}
            placeholder="전체 언론사"
          />
        </label>
        <label>
          등록일
          <input
            type="date"
            value={date}
            onChange={(event) => onDateChange(event.target.value)}
          />
        </label>
      </div>

      <p>{filteredArticles.length}개의 기사</p>

      {filteredArticles.map((article) => (
        <button
          className="article"
          key={article._id}
          onClick={() => onOpenArticle(article._id)}
        >
          <div>
            <span className="badge">{labels[article.status]}</span>
            <h2>{article.title}</h2>
            <p>
              {article.publisher} ·{' '}
              {new Date(article.createdAt).toLocaleDateString('ko-KR')} · 등록자{' '}
              {article.registrants.length}명
            </p>
          </div>
          <span>자세히 보기 →</span>
        </button>
      ))}

      {!filteredArticles.length && (
        <section className="card empty">
          <h2>표시할 기사가 없습니다.</h2>
          <p>새 기사를 등록하거나 검색 조건을 변경하세요.</p>
        </section>
      )}
    </>
  );
}

type UploadPageProps = {
  url: string;
  preview: Preview | null;
  busy: boolean;
  onUrlChange: (value: string) => void;
  onPrepare: () => void;
  onRegister: () => void;
};

function UploadPage({
  url,
  preview,
  busy,
  onUrlChange,
  onPrepare,
  onRegister,
}: UploadPageProps) {
  return (
    <section className="narrow">
      <h1>기사 보관하기</h1>
      <p>URL을 입력하면 제목과 본문을 자동 수집합니다.</p>

      <div className="card">
        <label>
          기사 URL
          <input
            type="url"
            value={url}
            onChange={(event) => onUrlChange(event.target.value)}
            placeholder="https://…"
          />
        </label>
        <button disabled={busy || !url} onClick={onPrepare}>
          기사 가져오기
        </button>
      </div>

      {preview && (
        <div className="card">
          <span className="badge">
            {preview.existing ? '이미 보관된 기사' : '수집 결과 미리보기'}
          </span>
          <h2>{preview.article.title}</h2>
          <p>{preview.article.publisher}</p>
          <div className="body preview">{preview.article.content}</div>
          <p>
            {preview.existing
              ? '같은 기사에 내 지갑을 추가 등록자로 연결합니다.'
              : '수집한 원문을 보관하고 해시를 블록체인에 등록합니다.'}
          </p>
          <button disabled={busy} onClick={onRegister}>
            {preview.existing ? '추가 등록자로 참여' : '지갑으로 등록 승인'}
          </button>
        </div>
      )}
    </section>
  );
}

type DetailPageProps = {
  article: Article;
  currentVersion: Version;
  version: number;
  before: number;
  busy: boolean;
  onBack: () => void;
  onCheck: () => void;
  onVerify: () => void;
  onVersionChange: (index: number) => void;
  onBeforeChange: (index: number) => void;
};

function DetailPage({
  article,
  currentVersion,
  version,
  before,
  busy,
  onBack,
  onCheck,
  onVerify,
  onVersionChange,
  onBeforeChange,
}: DetailPageProps) {
  const comparison =
    article.versions.length > 1
      ? diffWords(
          `${article.versions[before].title}\n${article.versions[before].content}`,
          `${currentVersion.title}\n${currentVersion.content}`,
        )
      : [];

  return (
    <>
      <button className="link" onClick={onBack}>
        ← 기사 목록
      </button>
      <h1>{article.title}</h1>

      <div className="card">
        <p>
          {article.publisher} ·{' '}
          <a href={article.url} target="_blank" rel="noreferrer">
            원문 페이지 ↗
          </a>
        </p>
        <p>등록자 {article.registrants.length}명</p>
        {article.registrants.map((registrant) => (
          <code key={registrant}>
            {registrant}
            <br />
          </code>
        ))}
        <p>다음 자동 점검 정책: 3일 간격 (예약 실행은 6단계)</p>
        <button disabled={busy} onClick={onCheck}>
          지금 변경 확인
        </button>
      </div>

      <div className="columns">
        <aside className="card">
          <h2>변경 이력</h2>
          {article.versions.map((item, index) => (
            <button
              className={index === version ? 'timeline active' : 'timeline'}
              key={index}
              onClick={() => onVersionChange(index)}
            >
              버전 {index + 1} · {labels[item.status]}
              <small>
                {new Date(item.collectedAt).toLocaleString('ko-KR')}
              </small>
            </button>
          ))}
        </aside>

        <section className="card">
          <span className="badge">{labels[currentVersion.status]}</span>
          <h2>{currentVersion.title}</h2>
          {currentVersion.status === 'UNAVAILABLE' && (
            <p className="notice">
              수집 시 접근할 수 없어 마지막으로 보관한 본문을 표시합니다. 삭제가
              확정된 것은 아닙니다.
            </p>
          )}
          <div className="body">{currentVersion.content}</div>
          <hr />
          <p>거래 해시</p>
          <code>{currentVersion.txHash}</code>
          <p>콘텐츠 해시</p>
          <code>{currentVersion.hash}</code>
          <p>
            이 검증은 보관본의 일치를 확인하며 기사 사실 여부를 판정하지
            않습니다.
          </p>
          <button disabled={busy} onClick={onVerify}>
            이 버전 무결성 검증
          </button>
        </section>
      </div>

      {article.versions.length > 1 && (
        <section className="card">
          <h2>버전 비교</h2>
          <label>
            비교 기준
            <select
              value={before}
              onChange={(event) => onBeforeChange(Number(event.target.value))}
            >
              {article.versions.map((_, index) => (
                <option key={index} value={index}>
                  버전 {index + 1}
                </option>
              ))}
            </select>
          </label>
          <p>
            기준 버전 {before + 1} → 선택 버전 {version + 1} · 초록: 추가 / 빨강:
            삭제
          </p>
          <div className="body">
            {comparison.map((part, index) =>
              part.added ? (
                <ins key={index}>{part.value}</ins>
              ) : part.removed ? (
                <del key={index}>{part.value}</del>
              ) : (
                <span key={index}>{part.value}</span>
              ),
            )}
          </div>
        </section>
      )}
    </>
  );
}

function App() {
  const [page, setPage] = useState<Page>('home');
  const [wallet, setWallet] = useState('');
  const [articles, setArticles] = useState<Article[]>([]);
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [url, setUrl] = useState('');
  const [query, setQuery] = useState('');
  const [publisher, setPublisher] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [before, setBefore] = useState(0);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');

    try {
      await action();
    } catch (caughtError: any) {
      setError(
        caughtError.code === 4001 || caughtError.code === 'ACTION_REJECTED'
          ? '지갑 요청을 취소했습니다. 다시 시도할 수 있습니다.'
          : caughtError.message,
      );
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setArticles(await api('/articles'));
  }

  useEffect(() => {
    void run(refresh);

    const resetWallet = () => setWallet('');
    window.ethereum?.on('accountsChanged', resetWallet);
    window.ethereum?.on('chainChanged', resetWallet);

    return () => {
      window.ethereum?.removeListener('accountsChanged', resetWallet);
      window.ethereum?.removeListener('chainChanged', resetWallet);
    };
  }, []);

  async function connect() {
    if (!window.ethereum) {
      throw Error('MetaMask를 설치한 뒤 다시 연결하세요.');
    }

    const config = await api('/config');
    const chainId = `0x${config.chainId.toString(16)}`;

    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId }],
      });
    } catch (caughtError: any) {
      const message = String(caughtError?.message || '').toLowerCase();
      if (caughtError?.code !== 4902 && !message.includes('unrecognized chain')) {
        throw caughtError;
      }

      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId,
            chainName: 'ArticleVault Local',
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
            rpcUrls: ['http://127.0.0.1:8545'],
          },
        ],
      });
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId }],
      });
    }

    const provider = new BrowserProvider(window.ethereum);
    await provider.send('eth_requestAccounts', []);
    const signer = await provider.getSigner();
    setWallet(await signer.getAddress());
    return new Contract(config.address, config.abi, signer);
  }

  async function openArticle(id: string) {
    const article = await api(`/articles/${id}`);
    setSelectedArticle(article);
    setVersion(article.versions.length - 1);
    setBefore(Math.max(0, article.versions.length - 2));
    setPage('detail');
  }

  async function registerArticle() {
    const currentPreview = preview!;
    const contract = await connect();
    let transaction;

    if (currentPreview.existing) {
      transaction = await contract.addRegistrant(currentPreview.article._id);
    } else {
      transaction = await contract.registerArticle(
        currentPreview.article._id,
        currentPreview.article.hash,
      );
    }

    setMessage('블록체인 확인을 기다리고 있습니다…');
    localStorage.setItem(
      'pendingRegistration',
      JSON.stringify({
        token: currentPreview.token,
        id: currentPreview.article._id,
        existing: currentPreview.existing,
        txHash: transaction.hash,
      }),
    );
    await transaction.wait();
    await recoverRegistration();
  }

  async function recoverRegistration() {
    const saved = localStorage.getItem('pendingRegistration');
    if (!saved) return;

    const pending = JSON.parse(saved);
    await api(
      pending.existing
        ? `/articles/${pending.id}/join`
        : `/confirm/${pending.token}`,
      { txHash: pending.txHash },
    );
    localStorage.removeItem('pendingRegistration');
    await refresh();
    await openArticle(pending.id);
    setMessage('등록을 완료했습니다.');
    setPreview(null);
  }

  async function prepareArticle() {
    setPreview(await api('/prepare', { url }));
  }

  async function checkArticle() {
    const article = selectedArticle!;
    const result = await api(`/articles/${article._id}/check`, {});
    await openArticle(article._id);
    setMessage(result.message);
  }

  async function verifyVersion() {
    const article = selectedArticle!;
    const result = await api(`/articles/${article._id}/verify/${version}`);
    setMessage(
      result.matches
        ? '검증 성공: 보관본이 블록체인 해시와 일치합니다.'
        : '검증 실패: 보관본과 블록체인 해시가 다릅니다.',
    );
  }

  const currentVersion = selectedArticle?.versions[version];

  return (
    <>
      <Header
        busy={busy}
        wallet={wallet}
        onHome={() => setPage('home')}
        onUpload={() => setPage('upload')}
        onConnect={() => {
          void run(async () => {
            await connect();
          });
        }}
      />

      <main>
        {error && (
          <div role="alert" className="notice error">
            {error}
          </div>
        )}
        {message && (
          <div role="status" className="notice">
            {message}
          </div>
        )}
        {busy && <p role="status">처리 중입니다…</p>}
        {localStorage.getItem('pendingRegistration') && (
          <button
            disabled={busy}
            onClick={() => {
              void run(recoverRegistration);
            }}
          >
            이전 등록 거래 확인 및 복구
          </button>
        )}

        {page === 'home' && (
          <HomePage
            articles={articles}
            query={query}
            publisher={publisher}
            date={date}
            onQueryChange={setQuery}
            onPublisherChange={setPublisher}
            onDateChange={setDate}
            onOpenArticle={(id) => {
              void run(() => openArticle(id));
            }}
            onNewArticle={() => {
              setPage('upload');
              setPreview(null);
            }}
          />
        )}

        {page === 'upload' && (
          <UploadPage
            url={url}
            preview={preview}
            busy={busy}
            onUrlChange={(value) => {
              setUrl(value);
              setPreview(null);
            }}
            onPrepare={() => {
              void run(prepareArticle);
            }}
            onRegister={() => {
              void run(registerArticle);
            }}
          />
        )}

        {page === 'detail' && selectedArticle && currentVersion && (
          <DetailPage
            article={selectedArticle}
            currentVersion={currentVersion}
            version={version}
            before={before}
            busy={busy}
            onBack={() => setPage('home')}
            onCheck={() => {
              void run(checkArticle);
            }}
            onVerify={() => {
              void run(verifyVersion);
            }}
            onVersionChange={setVersion}
            onBeforeChange={setBefore}
          />
        )}
      </main>

      <footer>
        기사 보관소 · 원문은 데이터베이스에, 검증 기록은 블록체인에 보관됩니다.
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
