import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { categoryList, loginSchema, priceSchema, productSchema, registrationSchema, type ApiCategory, type Product, type ProductImage, type User } from '../domain';
import { readDemoProducts, writeDemoProducts } from '../services/demo';
import { ApiError, api, clearSession, imageMaxBytes, imageTypes, onSessionExpired, safeMediaUrl, toProduct, validateImageFile } from '../services/api';
import { createRealtimeSocket, realtime } from '../services/realtime';
import { mergeMessages, resumeHistory } from '../services/messageHistory';
import { ArrowRight, ArrowUp, Compass, Eye, EyeOff, ImageOff, Menu, MessageCircle, Plus, Search, Sparkles, UserRound, X } from 'lucide-react';
import { Brand, CategoryIcon, Discovery, GlobalSearch, Hero } from './Brand';
const isDemo = import.meta.env.VITE_DEMO_MODE !== 'false';
const money = (price: string) => `${Number(price).toLocaleString('fr-FR', { minimumFractionDigits: Number.isInteger(Number(price)) ? 0 : 2 })} MAD`;
function actionError(cause: unknown, fallback: string): string {
  if (!(cause instanceof Error)) return fallback;
  if (cause instanceof ApiError && cause.requestId && /^[A-Za-z0-9._-]{1,128}$/.test(cause.requestId)) {
    return `${cause.message} Référence : ${cause.requestId}`;
  }
  return cause.message;
}

type ListingStatus = 'ACTIVE' | 'REMOVED';

// Resolve an explicit link even when it points beyond the first page.
async function pagesThrough<T extends { id: string }>(
  target: string | null,
  load: (cursor?: string) => Promise<{ items: T[]; nextCursor: string | null }>,
  signal: AbortSignal,
) {
  const items = new Map<string, T>();
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await load(cursor);
    signal.throwIfAborted();
    for (const item of page.items) items.set(item.id, item);
    cursor = page.nextCursor ?? undefined;
    if (!target || items.has(target) || !cursor) break;
    if (seen.has(cursor)) throw new Error('La pagination a échoué. Réessayez.');
    seen.add(cursor);
  } while (cursor);
  return { items: [...items.values()], nextCursor: cursor ?? null };
}

export default function App() {
  const [products, setProducts] = useState<Product[]>(() => isDemo ? readDemoProducts() : []);
  const [apiCategories, setApiCategories] = useState<ApiCategory[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(!isDemo);
  const [restoreError, setRestoreError] = useState('');
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [myProductsStatus, setMyProductsStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(isDemo ? 'ready' : 'idle');
  const [myProductsRetry, setMyProductsRetry] = useState(0);
  const [myProductsCursor, setMyProductsCursor] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [homeStatus, setHomeStatus] = useState<'loading' | 'ready' | 'error'>(isDemo ? 'ready' : 'loading');
  const [catalogRetry, setCatalogRetry] = useState(0);
  const location = useLocation();
  const editId = location.pathname.match(/^\/annonces\/([^/]+)\/modifier\/?$/)?.[1] ?? null;
  const listingStatus: ListingStatus = location.pathname === '/profil' &&
    new URLSearchParams(location.search).get('statut') === 'retirees' ? 'REMOVED' : 'ACTIVE';
  const listingRequest = useRef<AbortController | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);
  useEffect(() => {
    const titles: Record<string, string> = { catalogue: 'Explorer', connexion: 'Connexion', inscription: 'Inscription', produit: 'Annonce', annonces: 'Mes annonces', profil: 'Mon profil', messages: 'Messages', assistant: 'Assistant' };
    document.title = (titles[location.pathname.split('/')[1]] || 'Seconde main au Maroc') + ' · RetroMarket';
    document.documentElement.scrollTop = 0;
  }, [location.pathname]);
  useEffect(() => { const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && menuOpen) { setMenuOpen(false); menuToggleRef.current?.focus(); } }; window.addEventListener('keydown', closeOnEscape); return () => window.removeEventListener('keydown', closeOnEscape); }, [menuOpen]);
  useEffect(() => { if (isDemo) writeDemoProducts(products); }, [products]);
  useEffect(() => {
    if (isDemo) return;
    const controller = new AbortController();
    void Promise.all([api.categories(controller.signal), api.products({ limit: 20 }, controller.signal)])
      .then(([categoryPage, productPage]) => {
        if (controller.signal.aborted) return;
        setApiCategories(categoryPage.items);
        setProducts(current => {
          const owned = current.filter(item => item.ownerId);
          const ids = new Set(owned.map(item => item.id));
          return [...owned, ...productPage.items.filter(item => !ids.has(item.id)).map(item => toProduct(item, categoryPage.items))];
        }); setHomeStatus('ready');
      }).catch(() => { if (!controller.signal.aborted) setHomeStatus('error'); });
    return () => controller.abort();
  }, [catalogRetry]);
  useEffect(() => {
    if (isDemo) return;
    const controller = new AbortController();
    void api.restore()
      .then(restored => { if (!controller.signal.aborted && restored) activateUser(restored); })
      .catch(cause => { if (!controller.signal.aborted) setRestoreError(actionError(cause, 'Impossible de vérifier la session.')); })
      .finally(() => { if (!controller.signal.aborted) setRestoring(false); });
    const unsubscribe = onSessionExpired(() => { setUser(null); setProducts((current) => current.filter((product) => !product.ownerId)); });
    return () => { controller.abort(); unsubscribe(); };
  }, [restoreAttempt]);
  useEffect(() => {
    if (isDemo || !user) { setMyProductsCursor(null); setMyProductsStatus(isDemo ? 'ready' : 'idle'); return; }
    const controller = new AbortController();
    setMyProductsStatus('loading');
    listingRequest.current = controller;
    setMyProductsCursor(null);
    void pagesThrough(editId, cursor => api.myProducts(cursor, controller.signal, listingStatus), controller.signal).then((page) => {
      if (controller.signal.aborted) return;
      setMyProductsCursor(page.nextCursor);
      const owned = page.items.map((item) => toProduct(item, apiCategories, user.id, item.version));
      const ids = new Set(owned.map(item => item.id));
      setProducts(current => [...owned, ...current.filter(item => !item.ownerId && !ids.has(item.id))]);
      if (!controller.signal.aborted) setMyProductsStatus('ready');
    }).catch(() => { if (!controller.signal.aborted) setMyProductsStatus('error'); });
    return () => controller.abort();
  }, [user, apiCategories, myProductsRetry, editId, listingStatus]);
  const flash = (text: string) => { setNotice(text); window.setTimeout(() => setNotice(''), 4000); };
  const activateUser = (account: User) => { setProducts((current) => current.filter((product) => !product.ownerId || product.ownerId === account.id)); setUser(account); };
  const addOrUpdate = (product: Product) => setProducts((current) => current.some((item) => item.id === product.id) ? current.map((item) => item.id === product.id ? product : item) : [product, ...current]);
  const setProductImages = (id: string, images: ProductImage[]) => setProducts((current) => current.map((product) => product.id === id ? { ...product, images } : product));
  const remove = (id: string) => setProducts((current) => current.filter((product) => product.id !== id));
  const saveProduct = async (product: Product) => {
    if (isDemo) { addOrUpdate(product); return; }
    if (!product.categoryId) throw new Error('Choisissez une catégorie valide.');
    const dto = product.version && product.id ? await api.updateProduct(product.id, {
      version: product.version, title: product.title, description: product.description, price: product.price, categoryId: product.categoryId,
    }) : await api.createProduct({ title: product.title, description: product.description, price: product.price, categoryId: product.categoryId });
    addOrUpdate(toProduct(dto, apiCategories, user?.id, product.version ? product.version + 1 : undefined));
  };
  const removeProduct = async (id: string) => {
    if (!isDemo) await api.removeProduct(id);
    remove(id);
  };
  const loadMoreMyProducts = async () => {
    if (isDemo || !user || !myProductsCursor) return;
    const signal = listingRequest.current?.signal;
    if (!signal || signal.aborted) return;
    const page = await api.myProducts(myProductsCursor, signal, listingStatus);
    if (signal.aborted) return;
    const owned = page.items.map((item) => toProduct(item, apiCategories, user.id, item.version));
    setProducts((current) => {
      const merged = new Map(current.filter((product) => product.ownerId === user.id).map((product) => [product.id, product]));
      for (const product of owned) merged.set(product.id, product);
      return [...current.filter(item => !item.ownerId && !merged.has(item.id)), ...merged.values()];
    });
    setMyProductsCursor(page.nextCursor);
  };

  return <><a className="skip-link" href="#main">Aller au contenu</a>
    <header className={menuOpen ? 'site-header menu-is-open' : 'site-header'}>
      <div className="header-inner">
        <Brand/>
        <GlobalSearch/>
        <button ref={menuToggleRef} className="menu-toggle" type="button"
          aria-label={menuOpen ? 'Fermer la navigation principale' : 'Ouvrir la navigation principale'}
          aria-controls="primary-navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? <X/> : <Menu/>}
        </button>
        {menuOpen && <button className="menu-backdrop" type="button" aria-label="Fermer le menu de navigation" onClick={() => setMenuOpen(false)}/>}
        <nav id="primary-navigation" className={menuOpen ? 'primary-nav is-open' : 'primary-nav'} aria-label="Navigation principale">
          <NavLink to="/catalogue" onClick={() => setMenuOpen(false)}><Compass size={19}/>Explorer</NavLink>
          <NavLink to="/assistant" onClick={() => setMenuOpen(false)}><Sparkles size={19}/>Assistant</NavLink>
          {user ? <NavLink to="/messages" onClick={() => setMenuOpen(false)}><MessageCircle size={19}/>Messages</NavLink>
            : <><NavLink to="/connexion" onClick={() => setMenuOpen(false)}><UserRound size={19}/>Connexion</NavLink>
              <NavLink className="register-link" to="/inscription" onClick={() => setMenuOpen(false)}>Créer un compte</NavLink></>}
        </nav>
        <div className="header-actions">
          {user && <Link className="user-avatar" to="/profil" aria-label="Mon profil">{user.name.slice(0, 1).toUpperCase()}</Link>}
          <Link className="button sell-link" to="/annonces/nouvelle" aria-label="Déposer une annonce"><Plus size={19}/>Vendre</Link>
        </div>
      </div>
    </header>
    {isDemo && <div className="demo-banner"><span aria-hidden="true">●</span> Démonstration locale · Données fictives · API non connectée</div>}{notice && <div role="status" className="toast">{notice}</div>}
    <main id="main">{restoring ? <p className="page-wrap" role="status">Vérification de votre session…</p>
      : restoreError ? <section className="page-wrap"><p role="alert">{restoreError}</p>
        <button className="button" onClick={() => { setRestoreError(''); setRestoring(true); setRestoreAttempt(n => n + 1); }}>Réessayer</button></section>
      : <Routes>
      <Route path="/" element={<Home products={products} status={homeStatus} categories={apiCategories} demo={isDemo} onRetry={() => { setHomeStatus('loading'); setCatalogRetry((key) => key + 1); }} />} /><Route path="/catalogue" element={<Catalog products={products} demo={isDemo} categories={apiCategories} />} /><Route path="/produit/:id" element={<Detail products={products} user={user} demo={isDemo} categories={apiCategories} />} />
      <Route path="/connexion" element={<Auth register={false} demo={isDemo} onLogin={(u) => { activateUser(u); flash(isDemo ? 'Connexion de démonstration réussie.' : 'Connexion réussie.'); }} />} /><Route path="/inscription" element={<Auth register demo={isDemo} onLogin={(u) => { activateUser(u); flash(isDemo ? 'Compte de démonstration créé.' : 'Compte créé.'); }} />} />
      <Route path="/annonces/nouvelle" element={user ? <ProductForm user={user} categories={apiCategories} demo={isDemo} onSave={saveProduct} /> : <Navigate to="/connexion" replace state={{ from: `${location.pathname}${location.search}` }} />} />
      <Route path="/annonces/:id/modifier" element={user ? <EditRoute key={editId} status={myProductsStatus} retry={() => setMyProductsRetry(n => n + 1)} products={products} user={user} categories={apiCategories} demo={isDemo} onSave={saveProduct} onImages={setProductImages} /> : <Navigate to="/connexion" replace state={{ from: `${location.pathname}${location.search}` }} />} />
      <Route path="/profil" element={user ? <Profile filter={isDemo ? undefined : listingStatus} user={user} products={products} listingsStatus={myProductsStatus} listingsCursor={myProductsCursor} onRetryListings={() => setMyProductsRetry((key) => key + 1)} onLoadMoreListings={loadMoreMyProducts} onRename={async (name) => { const updated = isDemo ? { ...user, name, displayName: name } : await api.updateMe(name); setUser(updated); }} onLogout={async () => { if (!isDemo) await api.logout(); setUser(null); setProducts((current) => current.filter((product) => product.ownerId !== user.id)); flash(isDemo ? 'Session de démonstration terminée.' : 'Session terminée.'); }} onRemove={async (id) => { await removeProduct(id); flash('Annonce supprimée.'); }} /> : <Navigate to="/connexion" replace state={{ from: `${location.pathname}${location.search}` }} />} />
      <Route path="/messages" element={user ? <Messages products={products} demo={isDemo} user={user} /> : <Navigate to="/connexion" replace state={{ from: `${location.pathname}${location.search}` }} />} /><Route path="/assistant" element={<Assistant key={user?.id ?? 'public'} products={products} demo={isDemo} categories={apiCategories} user={user} />} /><Route path="*" element={<NotFound />} />
    </Routes>}</main>
    {['/', '/catalogue'].includes(location.pathname) && <AssistantWidget key={location.pathname + (user?.id ?? 'public')} products={products} demo={isDemo} categories={apiCategories} user={user} />}
    <footer><Brand/><span>Les objets changent de mains.</span><Link to="/catalogue">Catalogue</Link>
      {!user && <Link to="/inscription">Créer un compte</Link>}<span>© 2026 RetroMarket</span>
    </footer></>;
}

export function Home({ products, status, categories, demo, onRetry }: { products: Product[]; status: 'loading' | 'ready' | 'error'; categories: ApiCategory[]; demo: boolean; onRetry: () => void }) {
  const visibleCategories = demo ? categoryList.map(label => ({ label })) : categories;
  return <><Discovery categories={visibleCategories}/><Hero/>
    <section className="content-section latest"><div className="section-heading">
      <h2>Dernières trouvailles<span className="period">.</span></h2>
      <Link className="text-link" to="/catalogue">Voir tout <ArrowRight size={18}/></Link>
    </div>
    {status === 'loading' ? <p role="status" className="subtle">Chargement des annonces…</p> : status === 'error' ? <div className="catalog-error" role="alert"><div><strong>Le catalogue est indisponible pour le moment.</strong></div><button type="button" className="button" onClick={onRetry}>Réessayer</button></div> : <ProductGrid products={products.filter((product) => product.active).slice(0, 4)} />}</section>
    <section className="sell-banner"><div><span className="eyebrow">À votre tour</span>
      <h2>Des trésors dans vos placards ?</h2></div>
      <Link to="/annonces/nouvelle" className="button light-button">Déposer une annonce <ArrowRight size={18}/></Link>
    </section></>;
}

function demoImage(id: string): { src: string; alt: string } | null { const images: Record<string, { src: string; alt: string }> = { p1: { src: '/images/camera.jpg', alt: 'Appareils photo anciens posés sur une surface en bois, visuel de démonstration' }, p2: { src: '/images/chair.jpg', alt: 'Chaise en bois dans un intérieur lumineux, visuel de démonstration' }, p3: { src: '/images/bicycle.jpg', alt: 'Vélo en ville, visuel de démonstration' }, p4: { src: '/images/books.jpg', alt: 'Pile de livres colorés, visuel de démonstration' } }; return images[id] || null; }
export function ProductArtwork({ image }: { image: { src: string; alt: string } | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [image?.src]);
  return image && !failed
    ? <img src={image.src} alt={image.alt} loading="lazy" onError={() => setFailed(true)} />
    : <span className="product-glyph" role="img" aria-label="Photo indisponible"><ImageOff/><small>Photo indisponible</small></span>;
}

function ProductGrid({ products }: { products: Product[] }) { const location = useLocation(); return products.length ? <div className="product-grid">{products.map((product) => { const cover = product.images?.[0]; const image = cover ? { src: cover.url, alt: product.title } : demoImage(product.id); const index = categoryList.findIndex((category) => category === product.category); return <Link to={`/produit/${product.id}`} className="product-card" state={{ catalog: location.pathname === '/catalogue' ? location.search : undefined }} key={product.id}><div className={`product-art tone-${index}`}><ProductArtwork image={image} /><span className="product-category">{product.category}</span>{image && !cover && <span className="sr-only">Photo de démonstration</span>}</div><div className="product-details"><div><strong>{product.title}</strong><small>Par {product.seller}</small></div><b>{money(product.price)}</b></div></Link>; })}</div> : <Empty title="Aucune annonce pour le moment" text="Revenez bientôt découvrir les nouveautés." />; }

export function Catalog({ products, demo, categories }: { products: Product[]; demo: boolean; categories: ApiCategory[] }) {
  const [params, setParams] = useSearchParams(); const query = [...(params.get('q') || '')].slice(0, 100).join(''); const availableCategories = demo ? categoryList.map((label) => ({ label })) : categories; const category = availableCategories.some((item) => item.label === params.get('categorie')) ? params.get('categorie')! : 'Toutes'; const [search, setSearch] = useState(query); const [sort, setSort] = useState('recent'); const [minInput, setMinInput] = useState(params.get('minPrice') || ''); const [maxInput, setMaxInput] = useState(params.get('maxPrice') || ''); const [remoteProducts, setRemoteProducts] = useState<Product[]>([]); const [nextCursor, setNextCursor] = useState<string | null>(null); const [loading, setLoading] = useState(!demo); const [retryKey, setRetryKey] = useState(0); const [loadError, setLoadError] = useState('');
  const [pricesOpen, setPricesOpen] = useState(Boolean(minInput || maxInput));
  useEffect(() => { setSearch(query); }, [query]);
  const min = canonicalFilterPrice(minInput), max = canonicalFilterPrice(maxInput);
  const priceError = (minInput.trim() && !min) || (maxInput.trim() && !max)
    ? 'Saisissez un prix entre 0,01 et 1 000 000 MAD, avec deux décimales au maximum.'
    : min && max && Number(min) > Number(max) ? 'Le prix minimum dépasse le prix maximum.' : '';
  useEffect(() => {
    if (priceError) return;
    const next = new URLSearchParams(params);
    for (const [field, value] of [['q', search.trim()], ['minPrice', min], ['maxPrice', max]] as const) {
      if (value) next.set(field, value);
      else next.delete(field);
    }
    if (next.toString() === params.toString()) return;
    const timer = window.setTimeout(() => setParams(next, { replace: true }), 250);
    return () => window.clearTimeout(timer);
  }, [search, min, max, priceError, params, setParams]);
  const minPrice = params.get('minPrice') || undefined; const maxPrice = params.get('maxPrice') || undefined;
  useEffect(() => { setMinInput(params.get('minPrice') || ''); setMaxInput(params.get('maxPrice') || ''); }, [params.get('minPrice'), params.get('maxPrice')]);
  const catalogRequest = useRef<AbortController | null>(null);
  const filters = useMemo(() => ({
    q: query || undefined, categoryId: categories.find(item => item.label === category)?.id,
    minPrice, maxPrice, limit: 20,
    sort: sort === 'price-up' ? 'price_asc' as const : sort === 'price-down' ? 'price_desc' as const : 'newest' as const,
  }), [categories, category, query, minPrice, maxPrice, sort]);
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    catalogRequest.current = controller;
    setLoading(true); setLoadError(''); setNextCursor(null);
    const timer = window.setTimeout(() => {
      void api.products(filters, controller.signal).then(page => {
        if (controller.signal.aborted) return;
        setRemoteProducts(page.items.map(item => toProduct(item, categories)));
        setNextCursor(page.nextCursor);
      }).catch(error => {
        if (!controller.signal.aborted) setLoadError(actionError(error, 'Le catalogue est indisponible.'));
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 200);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [demo, categories, filters, retryKey]);
  const visible = useMemo(() => {
    if (!demo) return remoteProducts;
    const lowerQuery = query.toLocaleLowerCase('fr');
    const minimum = minPrice ? Number(minPrice) : null;
    const maximum = maxPrice ? Number(maxPrice) : null;
    const list = products.filter((item) => item.active
      && (category === 'Toutes' || item.category === category)
      && (minimum === null || Number(item.price) >= minimum)
      && (maximum === null || Number(item.price) <= maximum)
      && (item.title + ' ' + item.description + ' ' + item.seller).toLocaleLowerCase('fr').includes(lowerQuery));
    return list.sort((a, b) => sort === 'price-up' ? Number(a.price) - Number(b.price) : sort === 'price-down' ? Number(b.price) - Number(a.price) : 0);
  }, [demo, products, remoteProducts, category, query, sort, minPrice, maxPrice]);
  const loadMore = async () => {
    const signal = catalogRequest.current?.signal;
    if (!nextCursor || loading || !signal || signal.aborted) return;
    setLoading(true);
    try {
      const page = await api.products({ ...filters, cursor: nextCursor }, signal);
      if (signal.aborted) return;
      setRemoteProducts(current => [...current, ...page.items.map(item => toProduct(item, categories))]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      if (!signal.aborted) setLoadError(actionError(error, 'Le catalogue est indisponible.'));
    } finally { if (!signal.aborted) setLoading(false); }
  };
  const updateCategory = (value: string) => { const next = new URLSearchParams(params); if (value === 'Toutes') next.delete('categorie'); else next.set('categorie', value); setParams(next); };
  const resetFilters = () => { setSearch(''); setMinInput(''); setMaxInput(''); setSort('recent'); setParams(new URLSearchParams()); };
  const hasActiveFilters = !!priceError || category !== 'Toutes' || Boolean(query || minPrice || maxPrice) || sort !== 'recent';
  return <section className="page-wrap catalog-page">
    <div className="catalog-masthead">
      <div className="page-heading catalog-heading">
        <span className="eyebrow">Explorer RetroMarket</span>
        <h1>Le catalogue<span className="period">.</span></h1>

      </div>
      {!loading && !loadError && <span className="catalog-total">{visible.length} annonce{visible.length === 1 ? '' : 's'}{demo ? ' · Démonstration locale' : ' affichée' + (visible.length === 1 ? '' : 's')}</span>}
    </div>
    <div className={'catalog-toolbar' + (pricesOpen ? ' show-prices' : '')}>
      <label className="search-field catalog-search"><Search size={20}/><input aria-label="Rechercher une annonce" value={search} onChange={(event) => setSearch([...event.target.value].slice(0, 100).join(''))} placeholder="Un objet, une idée…" /></label>
      <label className="sort-field catalog-sort"><span className="sr-only">Trier par</span><select aria-label="Trier par" value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Plus récents</option><option value="price-up">Prix croissant</option><option value="price-down">Prix décroissant</option></select></label>
      <button type="button" className="price-toggle" aria-expanded={pricesOpen}
        onClick={() => { setPricesOpen(!pricesOpen); }}>Prix{minInput || maxInput ? " •" : ""} {pricesOpen ? '−' : '+'}</button>
      <label className="sort-field catalog-price"><span className="catalog-field-label">Prix min.</span><input aria-label="Prix minimum" inputMode="decimal" value={minInput} onChange={(event) => setMinInput(event.target.value)} placeholder="0 MAD" /></label>
      <label className="sort-field catalog-price"><span className="catalog-field-label">Prix max.</span><input aria-label="Prix maximum" inputMode="decimal" value={maxInput} onChange={(event) => setMaxInput(event.target.value)} placeholder="Sans limite" /></label>
    </div>
    <div className="catalog-filter-row">
      <div className="filters catalog-filters" role="group" aria-label="Filtrer par catégorie">
        <button type="button" className={category === 'Toutes' ? 'filter selected' : 'filter'} aria-pressed={category === 'Toutes'} onClick={() => updateCategory('Toutes')}>Toutes</button>
        {availableCategories.map(({ label }) => <button type="button" key={label} className={category === label ? 'filter selected' : 'filter'} aria-pressed={category === label} onClick={() => updateCategory(label)}><CategoryIcon label={label}/>{label}</button>)}
      </div>
      {hasActiveFilters && <button type="button" className="catalog-reset" onClick={resetFilters}>Réinitialiser les filtres <span aria-hidden="true">↺</span></button>}
    </div>
    {priceError && <p role="alert" className="form-error">{priceError}</p>}
    {loadError && <div className="catalog-error" role="alert"><div><strong>Le catalogue est momentanément indisponible.</strong><p>{loadError}</p></div><button type="button" className="button" onClick={() => setRetryKey((key) => key + 1)}>Réessayer</button></div>}
    <div className="catalog-results" aria-busy={loading}>
      {loading && <div className="catalog-loading"><p role="status">Chargement des annonces…</p><div className="catalog-skeletons" aria-hidden="true"><span /><span /><span /></div></div>}
      {!loading && !loadError && visible.length > 0 && <><ProductGrid products={visible} /></>}
      {!loading && !loadError && visible.length === 0 && <div className="catalog-empty"><span className="eyebrow">AUCUNE CORRESPONDANCE</span><h2>Rien ne correspond à cette recherche.</h2><p>Essayez une autre catégorie ou retirez quelques filtres.</p><button type="button" className="button" onClick={resetFilters}>Effacer les filtres</button></div>}
    </div>
    {!demo && nextCursor && <button type="button" className="button catalog-more" onClick={() => void loadMore()} disabled={loading}>Charger plus d’annonces <span aria-hidden="true">↓</span></button>}
  </section>;
}

function canonicalFilterPrice(raw: string): string | undefined { const normalized = raw.trim().replace(',', '.'); if (!normalized) return undefined; if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(normalized)) return undefined; const [whole, fraction = ''] = normalized.split('.'); const canonical = `${whole}.${fraction.padEnd(2, '0')}`; return priceSchema.safeParse(canonical).success ? canonical : undefined; }

export function Detail({ products, user, demo, categories }: { products: Product[]; user: User | null; demo: boolean; categories: ApiCategory[] }) {
  const { id } = useParams(); const navigate = useNavigate(); const [remoteProduct, setRemoteProduct] = useState<{ id: string; product: Product } | null>(null); const [detailLoading, setDetailLoading] = useState(false); const [loadError, setLoadError] = useState(''); const [contactError, setContactError] = useState(''); const [contactBusy, setContactBusy] = useState(false);
  const { state } = useLocation();
  const catalog = typeof state?.catalog === 'string' && state.catalog.startsWith('?') ? state.catalog : '';
  const listedProduct = products.find((item) => item.id === id && item.active);
  useEffect(() => {
    if (demo || !id || listedProduct) { setDetailLoading(false); return; }
    const controller = new AbortController();
    setDetailLoading(true); setLoadError('');
    void api.product(id, controller.signal)
      .then((dto) => { if (!controller.signal.aborted) setRemoteProduct({ id, product: toProduct(dto, categories) }); })
      .catch((error) => { if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : 'Cette annonce est indisponible.'); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [demo, id, listedProduct, categories]);
  const product = listedProduct || (remoteProduct && remoteProduct.id === id ? remoteProduct.product : null);
  if (!product) return <section className="page-wrap">{loadError ? <p role="alert" className="form-error">{loadError}</p> : detailLoading ? <p role="status" className="subtle">Chargement de l’annonce…</p> : null}{!detailLoading && <Empty title="Annonce indisponible" text="Elle a peut-être déjà trouvé preneur."/>}<Link className="button" to="/catalogue">Retour au catalogue</Link></section>;
  const own = Boolean(user && (product.ownerId === user.id || product.sellerId === user.id));
  const cover = product.images?.[0]; const image = cover ? { src: cover.url, alt: product.title } : demo ? demoImage(product.id) : null;
  const contact = async () => {
    if (contactBusy) return;
    setContactBusy(true); setContactError('');
    try {
      if (!user) { await navigate('/connexion', { state: { from: `/produit/${encodeURIComponent(product.id)}` } }); return; }
      if (demo) { await navigate('/messages', { state: { item: product.id } }); return; }
      const conversation = await api.openConversation(product.id);
      await navigate(`/messages?conversation=${encodeURIComponent(conversation.id)}`);
    } catch (cause) { setContactError(cause instanceof Error ? cause.message : 'Impossible de contacter le vendeur.'); }
    finally { setContactBusy(false); }
  };
  return <section className="page-wrap"><Link className="back-link" to={`/catalogue${catalog}`}>← Retour au catalogue</Link><div className="detail-grid"><div className={`detail-art tone-${categoryList.findIndex((category) => category === product.category)}`}><ProductArtwork image={image} /></div>{(product.images?.length ?? 0) > 1 && <ul className="detail-gallery" aria-label="Photos de l'annonce">{product.images!.slice(1).map((item, index) => <li key={item.id}><img src={item.url} alt={`${product.title} (photo ${index + 2})`} width={item.width} height={item.height} loading="lazy" /></li>)}</ul>}<div className="detail-info"><span className="eyebrow">{product.category}</span><h1>{product.title}</h1><strong className="detail-price">{money(product.price)}</strong><p>{product.description}</p><div className="seller-box"><span className="seller-initial">{product.seller.slice(0, 1)}</span><span>Proposé par<strong>{product.seller}</strong></span></div>{own ? <Link className="button" to={`/annonces/${product.id}/modifier`}>Modifier mon annonce</Link> : <button type="button" className="button" disabled={contactBusy} onClick={() => void contact()}>{contactBusy ? 'Ouverture…' : 'Contacter le vendeur ↗'}</button>}{contactError && <p role="alert" className="form-error">{contactError}</p>}<small className="subtle">Vérifiez l'article avec le vendeur avant tout paiement.</small></div></div></section>;
}

function safeInternalDestination(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/catalogue';
  try { const url = new URL(value, window.location.origin); return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : '/catalogue'; } catch { return '/catalogue'; }
}

export function Auth({ register, demo, onLogin }: { register: boolean; demo: boolean; onLogin: (user: User) => void }) {
  const [invalidField, setInvalidField] = useState('');
  const navigate = useNavigate(); const location = useLocation(); const destination = safeInternalDestination((location.state as { from?: unknown } | null)?.from); const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirmation, setConfirmation] = useState(''); const initialNotice = (location.state as { notice?: unknown } | null)?.notice; const [notice, setNotice] = useState(typeof initialNotice === 'string' ? initialNotice : ''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const passwordSize = [...password].length;
  const passwordHint = register && passwordSize > 0 && passwordSize < 12
    ? 'Mot de passe trop court. Vous avez saisi ' + passwordSize + ' caractère' + (passwordSize === 1 ? '' : 's') + ' sur les 12 requis.'
    : '';
  useEffect(() => { const nextNotice = (location.state as { notice?: unknown } | null)?.notice; setNotice(typeof nextNotice === 'string' ? nextNotice : ''); }, [location.key]);
  const submit = async (event: React.FormEvent) => { event.preventDefault(); if (busy) return; const parsed = register ? registrationSchema.safeParse({ name, email, password, confirmation }) : loginSchema.safeParse({ email, password }); if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = String(issue?.path[0] ?? '');
      setInvalidField(field);
      setError(issue?.message || 'Vérifiez les champs.');
      event.currentTarget.querySelector<HTMLInputElement>('input[name="' + field + '"]')?.focus();
      return;
    }
    if (demo && !register && passwordSize < 12) {
      setInvalidField('password');
      setError('En démonstration, choisissez un mot de passe fictif de 12 caractères minimum.');
      event.currentTarget.querySelector<HTMLInputElement>('input[name="password"]')?.focus();
      return;
    }
    setInvalidField(''); setError(''); setNotice(''); setBusy(true); let registrationCreated = false; try {
    const cleanEmail = parsed.data.email;
    if (demo) { const displayName = register ? name.trim() : cleanEmail.split('@')[0]; onLogin({ id: `demo-${cleanEmail}`, name: displayName, displayName, email: cleanEmail, role: 'USER', createdAt: new Date().toISOString() }); }
    else { if (register) { await api.register({ email: cleanEmail, displayName: name.trim(), password: parsed.data.password }); registrationCreated = true; } const account = await api.login({ email: cleanEmail, password: parsed.data.password }); onLogin(account); }
    await navigate(destination, { replace: true });
  } catch (cause) { if (registrationCreated) { await navigate('/connexion', { replace: true, state: { from: destination, notice: 'Votre compte a été créé. La connexion automatique a échoué ; connectez-vous avec vos identifiants.' } }); return; } setError(cause instanceof ApiError && register && cause.status === 409
      ? 'Impossible de créer ce compte avec cette adresse. Essayez de vous connecter ou utilisez une autre adresse.'
      : cause instanceof ApiError && !register && cause.status === 401
        ? 'Adresse e-mail ou mot de passe incorrect.'
        : actionError(cause, 'La demande a échoué.')); } finally { setBusy(false); } };
  return <section className="auth-layout"><div className="auth-card"><span className="eyebrow">{register ? 'BIENVENUE SUR RETROMARKET' : 'HEUREUX DE VOUS REVOIR'}</span><h1>{register ? 'Créer un compte' : 'Se connecter'}<span className="period">.</span></h1><p>{register ? 'Publiez vos annonces et échangez avec les vendeurs.' : 'Retrouvez vos annonces et vos conversations.'}</p><form onSubmit={submit} noValidate onChange={() => { setError(''); setInvalidField(''); }}>{register && <TextField label="Nom public" name="name" invalid={invalidField === 'name'} value={name} onChange={setName} autoComplete="name" required/>}<TextField label="Adresse e-mail" name="email" invalid={invalidField === 'email'} value={email} onChange={setEmail} type="email" autoComplete="email" required/><TextField label="Mot de passe" name="password" invalid={invalidField === 'password'} value={password} onChange={setPassword} type="password" autoComplete={register ? 'new-password' : 'current-password'} required/><small className="field-note" id="password-note" aria-live="polite">{register ? passwordHint || 'Utilisez entre 12 et 128 caractères.' : demo ? 'Démonstration locale. Utilisez un mot de passe fictif de 12 caractères minimum.' : 'Votre mot de passe est sensible aux majuscules et aux minuscules.'}</small>{register && <TextField label="Confirmer le mot de passe" name="confirmation" invalid={invalidField === 'confirmation'} value={confirmation} onChange={setConfirmation} type="password" autoComplete="new-password" required/>}{notice && <p role="status" className="subtle">{notice}</p>}{error && <p id="auth-error" role="alert" className="form-error">{error}</p>}<button type="submit" className="button form-submit" disabled={busy}>{busy ? 'Patientez…' : register ? 'Créer mon compte' : 'Se connecter'} <span>↗</span></button></form><div className="auth-switch">{register ? 'Déjà membre ?' : 'Nouveau ici ?'} <Link to={register ? '/connexion' : '/inscription'} state={location.state}>{register ? 'Se connecter' : 'Créer un compte'}</Link></div></div><div className="auth-art"><img src="/images/retro-studio.jpg" alt=""/><p>Les objets changent <em>de mains.</em></p></div></section>;
}
function TextField({ label, name, invalid, value, onChange, type = 'text', autoComplete, required }: {
  label: string; name?: string; invalid?: boolean; value: string; onChange: (value: string) => void;
  type?: string; autoComplete?: string; required?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const id = 'field-' + (name ?? label.toLocaleLowerCase('fr').replaceAll(' ', '-'));
  return <div className="form-field"><label htmlFor={id}>{label}</label>
    <input id={id} name={name} type={type === 'password' && shown ? 'text' : type} value={value} onChange={event => onChange(event.target.value)}
      aria-invalid={invalid} aria-describedby={invalid ? 'auth-error' : name === 'password' ? 'password-note' : undefined}
      autoComplete={autoComplete} required={required}/>
    {type === 'password' && <button type="button" aria-label={(shown ? 'Masquer ' : 'Afficher ') + (name === 'confirmation' ? 'la confirmation' : 'le mot de passe')} className="eye" onClick={() => setShown(!shown)}>{shown ? <EyeOff size={18}/> : <Eye size={18}/>}</button>}
  </div>;
}

export function ProductForm({ user, categories, demo, onSave, existing, onImages }: { user: User; categories: ApiCategory[]; demo: boolean; onSave: (product: Product) => Promise<void>; existing?: Product; onImages?: (id: string, images: ProductImage[]) => void }) {
  const navigate = useNavigate(); const [title, setTitle] = useState(existing?.title || ''); const [description, setDescription] = useState(existing?.description || ''); const [price, setPrice] = useState(existing?.price || ''); const [category, setCategory] = useState<Product['category'] | ''>(existing?.category || ''); const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent) => { event.preventDefault(); if (busy) return; const normalizedPrice = canonicalFilterPrice(price) || price.trim(); const categoryId = categories.find((item) => item.label === category)?.id || existing?.categoryId; const parsed = productSchema.safeParse({ title, description, price: normalizedPrice, category, ...(categoryId ? { categoryId } : {}) }); if (!parsed.success) { setError(parsed.error.issues[0]?.message || 'Vérifiez les informations.'); return; } if (!demo && !categoryId) { setError('Sélectionnez une catégorie disponible.'); return; } setError(''); setBusy(true); try { await onSave({ id: existing?.id || `demo-${crypto.randomUUID()}`, title: parsed.data.title, description: parsed.data.description, category: parsed.data.category, categoryId, price: parsed.data.price, currency: 'MAD', seller: user.name, ownerId: user.id, active: true, ...(existing?.version ? { version: existing.version } : {}) }); await navigate('/profil'); } catch (cause) { setError(cause instanceof ApiError && cause.status === 409 && existing
    ? 'Cette annonce a été modifiée entre-temps. Rechargez la page pour vérifier la dernière version avant de réessayer.'
    : actionError(cause, 'La publication a échoué.')); } finally { setBusy(false); } };
  const availableCategories = demo ? categoryList.map((label) => ({ label })) : categories;
  return <section className="page-wrap form-page"><Link className="back-link" to="/profil">← Mon profil</Link><span className="eyebrow">{existing ? 'FAIRE ÉVOLUER' : 'DONNER UNE SECONDE VIE'}</span><h1>{existing ? 'Modifier votre annonce' : 'Déposer une annonce'}</h1><p>Décrivez l’objet, son état et ce qui est inclus.</p><form className="listing-form" noValidate onSubmit={submit}><label className="form-field"><span>Titre</span><input maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} required placeholder="Ex. Lampe de bureau en laiton"/></label><label className="form-field"><span>Description</span><textarea maxLength={5000} rows={5} value={description} onChange={(event) => setDescription(event.target.value)} required placeholder="Décrivez l'objet, son état, ce qui le rend unique…"/></label><div className="form-row"><label className="form-field"><span>Catégorie</span><select aria-label="Catégorie" value={category} onChange={(event) => setCategory(event.target.value)} required><option value="">Choisir une catégorie</option>{availableCategories.map((item) => <option key={item.label} value={item.label}>{item.label}</option>)}</select></label><label className="form-field"><span>Prix (MAD)</span><input inputMode="decimal" maxLength={11} value={price} onChange={(event) => setPrice(event.target.value)} required placeholder="0,00"/></label></div>{!demo && (existing?.id && existing.version ? <ImageManager productId={existing.id} images={existing.images ?? []} onChange={(images) => onImages?.(existing.id, images)} /> : <p className="field-note">Vous pourrez ajouter des photos une fois l'annonce publiée.</p>)}<div className="preview-note">Aperçu : {title || 'Votre titre'} · {price ? `${price} MAD` : 'Prix à définir'}</div>{error && <p role="alert" className="form-error">{error}</p>}<button type="submit" className="button" disabled={busy}>{busy ? 'Enregistrement…' : existing ? 'Enregistrer les modifications' : 'Publier l’annonce'} ↗</button></form></section>;
}
const imageSteps = { prepare: 'Préparation…', upload: 'Envoi de la photo…', confirm: 'Vérification…' } as const;
export function ImageManager({ productId, images, onChange }: { productId: string; images: ProductImage[]; onChange: (images: ProductImage[]) => void }) {
  const [step, setStep] = useState<keyof typeof imageSteps | null>(null);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const shown = images.filter((image) => safeMediaUrl(image.url));
  const choose = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget; const file = input.files?.[0]; input.value = '';
    if (!file || step) return;
    const problem = validateImageFile(file);
    if (problem) { setError(problem); return; }
    setError(''); setStep('prepare');
    try {
      const image = await api.uploadProductImage(productId, file, setStep);
      if (safeMediaUrl(image.url)) onChange([...images, image]);
    } catch (cause) { setError(cause instanceof ApiError && cause.status === 409
      ? 'La limite de cinq photos est atteinte. Supprimez une photo ou attendez la fin des envois en cours.'
      : actionError(cause, 'L’envoi de la photo a échoué.')); } finally { setStep(null); }
  };
  const remove = async (image: ProductImage) => {
    if (removing) return;
    setError(''); setRemoving(image.id);
    try { await api.removeProductImage(productId, image.id); onChange(images.filter((item) => item.id !== image.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'La suppression a échoué.'); } finally { setRemoving(null); }
  };
  return <fieldset className="image-manager"><legend>Photos ({shown.length}/5)</legend>
    {shown.length > 0 && <ul className="image-list">{shown.map((image, index) => <li key={image.id}><img src={image.url} alt={`Photo ${index + 1} de l'annonce`} width={image.width} height={image.height} loading="lazy" /><button type="button" className="delete-button" disabled={removing !== null || step !== null} onClick={() => void remove(image)}>{removing === image.id ? 'Suppression…' : 'Supprimer'}<span className="sr-only"> la photo {index + 1}</span></button></li>)}</ul>}
    {shown.length < 5 && <label className="form-field"><span>Ajouter une photo</span><input type="file" accept={imageTypes.join(',')} disabled={step !== null || removing !== null} onChange={(event) => void choose(event)} /></label>}
    <small className="field-note">JPEG, PNG ou WebP, {imageMaxBytes / 1024 / 1024} Mo maximum.</small>
    {step && <p role="status" className="field-note">{imageSteps[step]}</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </fieldset>;
}
function EditRoute({ products, user, categories, demo, onSave, onImages, status, retry }: {
  products: Product[]; user: User; categories: ApiCategory[]; demo: boolean;
  onSave: (product: Product) => Promise<void>; onImages: (id: string, images: ProductImage[]) => void;
  status: 'idle' | 'loading' | 'ready' | 'error'; retry: () => void;
}) {
  const { id } = useParams();
  const product = products.find(item => item.id === id && item.ownerId === user.id && item.active);
  if (status === 'error') return <section className="page-wrap"><p role="alert">Impossible de charger cette annonce.</p>
    <button className="button" onClick={retry}>Réessayer</button></section>;
  if (status !== 'ready') return <p role="status" className="page-wrap">Chargement de l’annonce…</p>;
  return product ? <ProductForm user={user} categories={categories} demo={demo} existing={product} onSave={onSave} onImages={onImages}/>
    : <section className="page-wrap"><Empty title="Annonce introuvable" text="Cette annonce a été retirée ou ne fait pas partie de vos annonces actives."/>
      <Link className="button" to="/profil">Retour au profil</Link></section>;
}

export function Profile({ filter, user, products, listingsStatus, listingsCursor, onRetryListings, onLoadMoreListings, onRename, onLogout, onRemove }: { filter?: ListingStatus; user: User; products: Product[]; listingsStatus: 'idle' | 'loading' | 'ready' | 'error'; listingsCursor: string | null; onRetryListings: () => void; onLoadMoreListings: () => Promise<void>; onRename: (name: string) => Promise<void>; onLogout: () => void | Promise<void>; onRemove: (id: string) => void | Promise<void> }) {
  const mine = products.filter(product => product.ownerId === user.id && (!filter || product.active === (filter === 'ACTIVE')));
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(user.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState('');
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadMore = async () => {
    if (loadingMore || !listingsCursor) return;
    setLoadingMore(true); setLoadMoreError('');
    try { await onLoadMoreListings(); }
    catch (cause) { setLoadMoreError(cause instanceof Error ? cause.message : 'Impossible de charger la suite de vos annonces.'); }
    finally { setLoadingMore(false); }
  };
  const rename = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = importName(name);
    if (!parsed) { setError('Le nom public est invalide.'); return; }
    setError(''); setBusy(true);
    try { await onRename(parsed); setEditingName(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'La mise à jour a échoué.'); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    if (removingId) return;
    setError(''); setRemovingId(id);
    try { await onRemove(id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'La suppression a échoué.'); }
    finally { setRemovingId(null); }
  };
  const logout = async () => {
    if (loggingOut) return;
    setError(''); setLoggingOut(true);
    try { await onLogout(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'La déconnexion a échoué.'); }
    finally { setLoggingOut(false); }
  };

  return <section className="page-wrap">
    <div className="profile-head">
      <span className="profile-avatar">{user.name.slice(0, 1).toUpperCase()}</span>
      <div><span className="eyebrow">VOTRE ESPACE</span><h1>Bonjour, {user.name}.</h1><p>{user.email}</p>
        {editingName ? <form className="profile-name-form" onSubmit={(event) => void rename(event)}><TextField label="Nom public" value={name} onChange={setName} autoComplete="nickname" required/><button type="submit" className="button" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button><button className="text-link" type="button" onClick={() => { setName(user.name); setEditingName(false); }}>Annuler</button></form> : <button type="button" className="text-link" onClick={() => setEditingName(true)}>Modifier mon nom public</button>}
      </div>
      <button type="button" className="button outline-button" onClick={() => void logout()} disabled={loggingOut}>{loggingOut ? 'Déconnexion…' : 'Se déconnecter'}</button>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="section-heading profile-subhead"><div><span className="eyebrow">VOTRE SÉLECTION</span><h2>Mes annonces <em>({mine.length})</em></h2></div><Link className="button" to="/annonces/nouvelle">＋ Nouvelle annonce</Link></div>
    {filter && <nav className="filters" aria-label="Statut de mes annonces">
      <Link className={filter === 'ACTIVE' ? 'filter selected' : 'filter'} aria-current={filter === 'ACTIVE' ? 'page' : undefined} to="/profil">Actives</Link>
      <Link className={filter === 'REMOVED' ? 'filter selected' : 'filter'} aria-current={filter === 'REMOVED' ? 'page' : undefined} to="/profil?statut=retirees">Retirées</Link>
    </nav>}
    {listingsStatus === 'loading' ? <p role="status" className="subtle">Chargement de vos annonces…</p> : listingsStatus === 'error' ? <div className="catalog-error" role="alert"><div><strong>Vos annonces sont momentanément indisponibles.</strong></div><button type="button" className="button" onClick={onRetryListings}>Réessayer</button></div> : mine.length ? <div className="owned-list">{mine.map((product) => <article className="owned-row" key={product.id}><span className="owned-glyph" aria-hidden="true"><CategoryIcon label={product.category}/></span><span className="owned-title"><strong>{product.title}</strong><small>{product.category} · {money(product.price)}</small></span>{product.active ? <><Link className="text-link" to={`/annonces/${product.id}/modifier`}>Modifier</Link><button type="button" className="delete-button" onClick={() => { if (window.confirm('Supprimer cette annonce ? Cette action est irréversible.')) void remove(product.id); }} disabled={removingId !== null}>{removingId === product.id ? 'Suppression…' : 'Supprimer'}</button></> : <span className="subtle">Annonce retirée</span>}</article>)}</div> : filter === 'REMOVED' ? <p>Aucune annonce retirée.</p> : <Empty title="Votre prochaine annonce commence ici" text="Les objets qui ne vous servent plus feront le bonheur de quelqu'un."/>}
    {listingsCursor && listingsStatus === 'ready' && <><button type="button" className="button outline-button" onClick={() => void loadMore()} disabled={loadingMore}>{loadingMore ? 'Chargement…' : 'Charger plus d’annonces'}</button>{loadMoreError && <p role="alert" className="form-error">{loadMoreError}</p>}</>}
  </section>;
}
function importName(value: string): string | null { const clean = value.trim(); return [...clean].length >= 1 && [...clean].length <= 50 && !/\p{Cc}/u.test(clean) ? clean : null; }

function Messages({ products, demo, user }: { products: Product[]; demo: boolean; user: User }) {
  const { state } = useLocation();
  const item = products.find(p => p.id === state?.item && p.active);
  return demo ? <DemoMessages key={item?.id ?? user.id} item={item}/> : <LiveMessages key={user.id} user={user} />;
}

function useChatScroll(lastId: string | number | undefined, outgoing: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const nearEnd = useRef(true);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    if (nearEnd.current || outgoing) box.scrollTop = box.scrollHeight;
    const onScroll = () => { nearEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 64; };
    box.addEventListener('scroll', onScroll);
    return () => box.removeEventListener('scroll', onScroll);
  }, [lastId, outgoing]);
  return ref;
}

function DemoMessages({ item }: { item?: Product }) {
  const seller = item?.seller ?? 'Yasmine';
  const title = item?.title ?? 'Appareil photo argentique';
  const [message, setMessage] = useState(''); const [items, setItems] = useState([{ body: 'Bonjour ! Je suis intéressée par votre annonce. Est-elle toujours disponible ?', time: '10:42', mine: false }, { body: 'Bonjour, oui elle est toujours disponible !', time: '10:48', mine: true }]); const send = (event: React.FormEvent) => { event.preventDefault(); const clean = message.trim().slice(0, 2000); if (!clean) return; setItems((current) => [...current, { body: clean, time: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), mine: true }]); setMessage(''); };
  const scroll = useChatScroll(items.length, true);
  return <section className="page-wrap"><span className="eyebrow">RESTER EN CONTACT</span><h1>Vos <em>conversations.</em></h1><p className="subtle">Conversation simulée · Les messages restent sur cette page.</p><div className="chat-shell"><aside className="conversation-list"><strong>Messages récents</strong><div className="conversation-choice"><span className="seller-initial">{seller.slice(0,1)}</span><span>{seller}<small>{title}</small></span></div></aside><section className="chat-thread" aria-label={`Conversation avec ${seller}`}><header className="thread-head"><span className="seller-initial">{seller.slice(0,1)}</span><strong>{seller}<small>{title}</small></strong><span className="simulation-tag">Simulation</span></header><div ref={scroll} className="chat-messages" aria-live="polite">{items.map((item, index) => <div key={`${item.time}-${index}`} className={item.mine ? 'message mine' : 'message'}><p>{item.body}</p><time>{item.time}</time></div>)}</div><form className="chat-form" onSubmit={send}><label className="sr-only" htmlFor="message-input">Votre message</label><input id="message-input" maxLength={2000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Écrire un message…"/><button type="submit" className="button" disabled={!message.trim()} aria-label="Envoyer"><ArrowUp size={20}/></button></form></section></div></section>;
}

export function LiveMessages({ user }: { user: User }) {
  const [params, setParams] = useSearchParams();
  const requestedId = params.get('conversation');
  const [conversations, setConversations] = useState<import('../domain').Conversation[]>([]);
  const [conversationCursor, setConversationCursor] = useState<string | null>(null);
  const [messages, setMessages] = useState<import('../domain').Message[]>([]);
  const scroll = useChatScroll(messages.at(-1)?.id, messages.at(-1)?.senderId === user.id);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('Chargement des conversations…');
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [sending, setSending] = useState(false);
  const [reconnect, setReconnect] = useState(0);
  const socketRef = useRef<ReturnType<typeof createRealtimeSocket> | null>(null);
  const messagesRef = useRef<import('../domain').Message[]>([]);
  const scope = useRef<AbortController | null>(null);
  const sendFlight = useRef(false), historyFlight = useRef(false), listFlight = useRef(false);
  const pendingSend = useRef<{ conversationId: string; body: string; clientMessageId: string } | null>(null);
  const selected = requestedId === null ? conversations[0] : conversations.find(item => item.id === requestedId);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    void pagesThrough(requestedId, cursor => api.conversations(cursor, controller.signal), controller.signal).then(page => {
      if (controller.signal.aborted) return;
      setConversations(current => page.items.map(item => {
        const local = current.find(thread => thread.id === item.id);
        return local && local.lastMessageSeq > item.lastMessageSeq ? local : item;
      }));
      setConversationCursor(page.nextCursor);
      setStatus(page.items.length ? '' : 'Aucune conversation pour le moment. Ouvrez une annonce pour contacter son vendeur.');
      if (requestedId !== null && page.items.length && !page.items.some(item => item.id === requestedId)) {
        setStatus('Cette conversation est introuvable ou inaccessible.');
      }
      if (requestedId === null && page.items[0]) setParams({ conversation: page.items[0].id }, { replace: true });
    }).catch(cause => { if (!controller.signal.aborted) { setError(actionError(cause, 'Liste indisponible.')); setStatus(''); } });
    return () => controller.abort();
  }, [user.id, reconnect, requestedId]);
  const merge = (incoming: import('../domain').Message[], id: string) => {
    messagesRef.current = mergeMessages(messagesRef.current, incoming, id);
    setMessages(messagesRef.current);
    const latest = messagesRef.current.at(-1);
    if (latest) setConversations(current => {
      const thread = current.find(item => item.id === id);
      if (!thread || latest.seq <= thread.lastMessageSeq) return current;
      return [{ ...thread, lastMessage: latest, lastMessageSeq: latest.seq, updatedAt: latest.createdAt },
        ...current.filter(item => item.id !== id)];
    });
  };
  useEffect(() => {
    if (!selected) { messagesRef.current = []; setMessages([]); setConnected(false); return; }
    const conversationId = selected.id, controller = new AbortController();
    scope.current = controller;
    let socket: ReturnType<typeof createRealtimeSocket> | null = null;
    const offline = () => {
      socket?.disconnect();
      setConnected(false);
      setStatus('Hors ligne. Vérifiez votre connexion, puis reprenez la conversation.');
    };
    window.addEventListener('offline', offline);
    messagesRef.current = []; setMessages([]); setHistoryCursor(null); setError('');
    setDraft(''); pendingSend.current = null; sendFlight.current = false; historyFlight.current = false; setSending(false);
    setStatus('Connexion à la conversation…'); setConnected(false);
    const mergePage = (page: import('../domain').MessagePage) => {
      if (controller.signal.aborted) return;
      merge(page.items, conversationId); setHistoryCursor(page.nextCursor);
    };
    const initial = api.messages(conversationId, 0, controller.signal).then(mergePage)
      .catch(cause => { if (!controller.signal.aborted) { setError(actionError(cause, 'Historique indisponible.')); setStatus(''); } });
    void api.me(controller.signal).then(() => {
      if (controller.signal.aborted) return;
      socket = createRealtimeSocket(); socketRef.current = socket;
      socket.on('message:created', (payload: unknown) => {
        if (controller.signal.aborted) return;
        const parsed = realtime.parseMessage(payload);
        if (parsed.success && parsed.data.conversationId === conversationId) {
          try { merge([parsed.data], conversationId); } catch { setError('Historique incohérent. Reprenez la connexion.'); setConnected(false); }
        }
      });
      socket.on('connect_error', () => { if (!controller.signal.aborted) { setConnected(false); setStatus('Temps réel indisponible ; réessayez la connexion.'); } });
      socket.on('disconnect', (reason: string) => {
        if (!controller.signal.aborted) {
          setConnected(false); setStatus('Hors ligne. Reprenez la connexion.');
          // The shared server forcibly disconnects expired/revoked sessions.
          if (reason === 'io server disconnect') clearSession();
        }
      });
      socket.on('connect', () => {
        setStatus('Synchronisation de l’historique…');
        void realtime.join(socket!, conversationId).then(async ({ lastMessageSeq }) => {
          await initial;
          if (controller.signal.aborted) return;
          await resumeHistory({ current: () => messagesRef.current, target: lastMessageSeq, signal: controller.signal,
            load: (afterSeq, cursor) => api.messages(conversationId, afterSeq, controller.signal, cursor), merge: mergePage });
          if (!controller.signal.aborted && socket?.connected) { setConnected(true); setStatus(''); }
        }).catch(cause => { if (!controller.signal.aborted) { setConnected(false); setError(actionError(cause, 'Synchronisation impossible.')); setStatus(''); } });
      });
      // A loopback server can still be reachable when the OS reports no Internet.
      socket.connect();
    }).catch(cause => { if (!controller.signal.aborted) { setError(actionError(cause, 'Session indisponible.')); setStatus(''); } });
    return () => {
      controller.abort();
      window.removeEventListener('offline', offline);
      if (socket) { if (socket.connected) void realtime.leave(socket, conversationId).catch(() => undefined); socket.removeAllListeners(); socket.disconnect(); }
      socketRef.current = null;
    };
  }, [selected?.id, user.id, reconnect]);
  const loadMoreHistory = async () => {
    const controller = scope.current;
    if (!selected || !historyCursor || !controller || historyFlight.current) return;
    historyFlight.current = true;
    try {
      const page = await api.messages(selected.id, undefined, controller.signal, historyCursor);
      if (!controller.signal.aborted) { merge(page.items, selected.id); setHistoryCursor(page.nextCursor); }
    } catch (cause) { if (!controller.signal.aborted) setError(actionError(cause, 'Historique indisponible.')); }
    finally { if (scope.current === controller) historyFlight.current = false; }
  };
  const loadMoreConversations = async () => {
    const controller = scope.current;
    if (!conversationCursor || !controller || listFlight.current) return;
    listFlight.current = true;
    try {
      const page = await api.conversations(conversationCursor, controller.signal);
      if (!controller.signal.aborted) { setConversations(current => [...current, ...page.items.filter(item => !current.some(existing => existing.id === item.id))]); setConversationCursor(page.nextCursor); }
    } catch (cause) { if (!controller.signal.aborted) setError(actionError(cause, 'Liste indisponible.')); }
    finally { listFlight.current = false; }
  };
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.replace(/\r\n?/g, '\n').trim(), controller = scope.current;
    if (!selected || controller?.signal.aborted || !body || [...body].length > 2000 || !controller || sendFlight.current) return;
    sendFlight.current = true; setSending(true);
    const pending = pendingSend.current;
    const clientMessageId = pending?.conversationId === selected.id && pending.body === body ? pending.clientMessageId : crypto.randomUUID();
    pendingSend.current = { conversationId: selected.id, body, clientMessageId }; setError('');
    try {
      const socket = socketRef.current;
      const sent = socket?.connected && connected
        ? await realtime.send(socket, selected.id, body, clientMessageId, user.id)
        : await api.sendMessage(selected.id, body, clientMessageId, controller.signal);
      if (controller.signal.aborted) return;
      if (sent.conversationId !== selected.id || sent.clientMessageId !== clientMessageId || sent.senderId !== user.id || sent.body !== body) throw new Error('Accusé incohérent. Brouillon conservé.');
      merge([sent], selected.id); pendingSend.current = null; setDraft('');
    } catch (cause) { if (!controller.signal.aborted) setError(actionError(cause, 'Message non confirmé. Réessayez avec le même brouillon.')); }
    finally { if (!controller.signal.aborted) { sendFlight.current = false; setSending(false); } }
  };
  return <section className="page-wrap"><span className="eyebrow">RESTER EN CONTACT</span><h1>Vos <em>conversations.</em></h1><p className="subtle">Messages enregistrés par le serveur · {connected ? 'temps réel connecté' : 'connexion temps réel en attente'}.</p>{((!connected && selected) || error) && <button type="button" className="button outline-button" onClick={() => setReconnect((current) => current + 1)}>Reprendre la connexion</button>}{status && <p role="status" className="subtle">{status}</p>}{error && <p role="alert" className="form-error">{error}</p>}<div className="chat-shell"><aside className="conversation-list"><strong>Messages récents</strong>{conversations.map((item) => { const other = item.buyer.id === user.id ? item.seller : item.buyer; return <button type="button" key={item.id} className="conversation-choice" aria-pressed={item.id === selected?.id} onClick={() => setParams({ conversation: item.id })}><span className="seller-initial">{other.displayName.slice(0, 1)}</span><span>{other.displayName}<small>{item.lastMessage ? 'Dernier message : ' + item.lastMessage.body : 'Nouvelle conversation'}</small></span></button>; })}{conversationCursor && <button type="button" className="text-link" onClick={() => void loadMoreConversations()}>Afficher plus</button>}</aside>{selected ? <section className="chat-thread" aria-label={`Conversation ${selected.id}`}><header className="thread-head"><span className="seller-initial">{(selected.buyer.id === user.id ? selected.seller.displayName : selected.buyer.displayName).slice(0, 1)}</span><strong>{selected.buyer.id === user.id ? selected.seller.displayName : selected.buyer.displayName}<small>Annonce RetroMarket</small></strong><span className="simulation-tag" title="État de votre connexion à la messagerie">{connected ? 'En ligne' : 'Hors ligne'}</span></header><div ref={scroll} className="chat-messages" aria-live="polite">{historyCursor && <button type="button" className="text-link" onClick={() => void loadMoreHistory()}>Charger la suite</button>}{messages.map((item) => <div key={item.id} className={item.senderId === user.id ? 'message mine' : 'message'}><p>{item.body}</p><time>{new Date(item.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time></div>)}</div><form className="chat-form" onSubmit={(event) => void send(event)}><label className="sr-only" htmlFor="message-input">Votre message</label><input id="message-input" maxLength={2000} disabled={sending} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Écrire un message…"/><button type="submit" className="button" disabled={sending || !draft.trim()} aria-label="Envoyer"><ArrowUp size={20}/></button></form></section> : <div className="chat-thread"><Empty title="Pas encore de conversation" text="Les échanges avec les vendeurs apparaîtront ici."/></div>}</div></section>;
}

export function Assistant({ products, demo, categories, user }: { products: Product[]; demo: boolean; categories: ApiCategory[]; user: User | null }) { const request = useRef<AbortController | null>(null); useEffect(() => () => request.current?.abort(), []); const [input, setInput] = useState(''); const [busy, setBusy] = useState(false); const [items, setItems] = useState<{ role: 'assistant' | 'user'; text: string; refs?: Product[]; simulated?: boolean }[]>([{ role: 'assistant', text: 'Bonjour ! Je peux vous aider à trouver une belle pièce parmi les annonces disponibles. Que recherchez-vous ?' }]); const send = async (event: React.FormEvent) => { event.preventDefault(); const query = input.trim().slice(0, 2000); if (!query || request.current) return; const controller = new AbortController(); request.current = controller; setItems((current) => [...current, { role: 'user', text: query }]); setInput(''); setBusy(true); try {
    if (!demo) { if (!user) throw new Error('Connectez-vous pour utiliser l’assistant.'); const result = await api.assistant(query, controller.signal, items.slice(-10).map((item) => ({ role: item.role, content: item.text }))); if (controller.signal.aborted) return; setItems((current) => [...current, { role: 'assistant', text: result.reply, simulated: result.mode === 'mock', refs: result.products.map((product) => toProduct(product, categories)) }]); }
    else { await new Promise((resolve) => window.setTimeout(resolve, 350)); if (controller.signal.aborted) return; const words = query.toLocaleLowerCase('fr').split(/\s+/).filter((word) => word.length > 3); const refs = products.filter((product) => product.active && words.some((word) => `${product.title} ${product.description} ${product.category}`.toLocaleLowerCase('fr').includes(word))).slice(0, 3); setItems((current) => [...current, { role: 'assistant', text: refs.length ? 'Voici quelques annonces qui pourraient vous plaire :' : 'Je n’ai pas trouvé de correspondance exacte. Essayez maison, livres, sport ou électronique.', refs }]); }
  } catch (cause) { if (controller.signal.aborted) return; setItems((current) => [...current, { role: 'assistant', text: cause instanceof Error ? cause.message : 'L’assistant est momentanément indisponible.' }]); } finally { if (!controller.signal.aborted) { request.current = null; setBusy(false); } } };
  const transcript = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = transcript.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [items, busy]);
  return <section className="assistant-layout"><div className="assistant-intro"><span className="eyebrow">VOTRE COMPAGNON DE TROUVAILLES</span><h1>Une idée en tête&nbsp;?<br/><em>Parlons-en.</em></h1><p>Décrivez ce que vous cherchez, je vous aide à explorer.</p><small>{demo ? 'ASSISTANT DE DÉMONSTRATION · RECHERCHE LOCALE' : 'ASSISTANT IA · RETROMARKET'}</small></div><div className="assistant-box"><div ref={transcript} className="assistant-messages" aria-live="polite">{items.map((item, index) => <article key={index} className={`assistant-message ${item.role}`}><div><p>{item.text}</p>{item.simulated && <small>SIMULATION DU FOURNISSEUR IA</small>}{item.refs?.length ? <div className="assistant-refs">{item.refs.map((product) => <Link key={product.id} to={`/produit/${product.id}`}>{product.title}<strong>{money(product.price)} ↗</strong></Link>)}</div> : null}</div></article>)}{items.length === 1 && <div className="suggestions">{['Appareil photo', 'Livres', 'Vélo'].map(idea =>
      <button type="button" key={idea} onClick={() => { setInput(idea); document.getElementById('assistant-input')?.focus(); }}>{idea}</button>)}</div>}
      {busy && <p className="typing" role="status">Je cherche…</p>}</div><form className="assistant-form" onSubmit={send}><label className="sr-only" htmlFor="assistant-input">Que recherchez-vous ?</label><input id="assistant-input" maxLength={2000} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Votre recherche…"/><button type="submit" className="button" disabled={busy || !input.trim()} aria-label="Envoyer"><ArrowUp size={20}/></button></form><small>Ne partagez pas d’informations personnelles.</small></div></section>;
}



function AssistantWidget({ products, demo, categories, user }: { products: Product[]; demo: boolean; categories: ApiCategory[]; user: User | null }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) document.querySelector<HTMLInputElement>('#assistant-widget-panel input')?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); toggle.current?.focus(); } };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open]);
  return <div className="assistant-widget">
    {open && <section id="assistant-widget-panel" className="assistant-widget-panel" role="dialog" aria-modal="false" aria-labelledby="assistant-widget-title">
      <header className="assistant-widget-header"><strong id="assistant-widget-title">Assistant RetroMarket</strong><button type="button" className="assistant-widget-close" onClick={() => { setOpen(false); toggle.current?.focus(); }} aria-label="Fermer l’assistant"><svg viewBox="0 0 24 24" focusable="false"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
      <Assistant key={user?.id ?? 'public'} products={products} demo={demo} categories={categories} user={user} />
    </section>}
    <button ref={toggle} type="button" className="assistant-widget-toggle" aria-label={open ? 'Fermer l’assistant' : 'Ouvrir l’assistant'} aria-expanded={open} aria-controls="assistant-widget-panel" onClick={() => setOpen((current) => !current)}><span className="assistant-widget-icon" aria-hidden="true"><Sparkles size={22}/></span></button>
  </div>;
}

function Empty({ title, text }: { title: string; text: string }) { return <div className="empty-state"><span aria-hidden="true">✳</span><h2>{title}</h2><p>{text}</p></div>; }
function NotFound() { return <section className="page-wrap missing"><span className="eyebrow">Erreur 404</span><h1>Page <em>introuvable.</em></h1><p>Le lien est incomplet ou la page a été déplacée.</p><Link className="button" to="/">Retour à l'accueil</Link></section>; }
