import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Camera, Search, Shirt, Sofa, Bike, Tag, X, LayoutGrid, Sparkles } from 'lucide-react';

export function Brand() {
  return <Link className="brand" to="/" aria-label="RetroMarket, accueil">
    <img width="36" height="36" alt="" src="/retromarket.svg"/>RetroMarket
  </Link>;
}

export function GlobalSearch() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [text, setText] = useState('');
  useEffect(() => setText(''), [pathname]);
  if (pathname === '/catalogue') return null;
  return <form role="search" className="global-search" onSubmit={async event => {
    event.preventDefault();
    await navigate(text.trim() ? '/catalogue?q=' + encodeURIComponent(text.trim()) : '/catalogue');
  }}>
    <Search size={19}/>
    <input value={text} onChange={event => setText([...event.target.value].slice(0, 100).join(''))}
      aria-label="Rechercher sur RetroMarket" placeholder="Que cherchez-vous ?"/>
    {text && <button type="button" aria-label="Effacer la recherche" onClick={() => setText('')}><X size={18}/></button>}
    <button type="submit" aria-label="Lancer la recherche"><ArrowRight size={19}/></button>
  </form>;
}

export function CategoryIcon({ label }: { label: string }) {
  const Icon = ({ Électronique: Camera, Maison: Sofa, Livres: BookOpen, Sport: Bike, Mode: Shirt } as Record<string, typeof Tag>)[label] || Tag;
  return <Icon size={19} strokeWidth={1.7} aria-hidden="true"/>;
}

export function Discovery({ categories }: { categories: { label: string }[] }) {
  return <nav className="discovery" aria-label="Univers du marché">
    <Link to="/catalogue"><LayoutGrid size={18}/>Toutes les annonces</Link>
    {categories.map(({ label }) => <Link className="category-card" key={label}
      to={'/catalogue?categorie=' + encodeURIComponent(label)}><CategoryIcon label={label}/>{label}</Link>)}
  </nav>;
}

export function Hero() {
  return <section className="hero">
    <div className="hero-copy">
      <span className="eyebrow"><Sparkles size={17}/> La seconde main au Maroc</span>
      <h1>Les objets changent<br/><em>de mains.</em></h1>
      <p>Chinez des pièces uniques ou donnez une seconde vie aux objets que vous aimez.</p>
      <Link className="button" to="/catalogue">Explorer les annonces <ArrowRight size={19}/></Link>
    </div>
    <div className="hero-photo">
      <img src="/images/retro-studio.jpg" alt="Radio, appareil argentique, livres et lampe orange vintage" fetchPriority="high"/>
      <svg className="stamp" viewBox="0 0 120 120" aria-hidden="true">
        <defs><path id="ring" d="M60,60m-41,0a41,41 0 1,1 82,0a41,41 0 1,1 -82,0"/></defs>
        <polygon points={Array.from({length: 48}, (_, i) => {
          const r = i % 2 ? 55 : 60;
          return [60 + Math.sin(i * Math.PI / 24) * r, 60 + Math.cos(i * Math.PI / 24) * r].join(',');
        }).join(' ')} fill="#f6cd62"/>
        <text><textPath href="#ring" textLength="257">SECONDE MAIN • RETROMARKET • </textPath></text>
        <path d="M60 28Q62 57 91 60Q62 63 60 92Q58 63 29 60Q58 57 60 28Z"/>
        <path d="M78 34Q79 43 88 44Q79 45 78 54Q77 45 68 44Q77 43 78 34Z"/>
      </svg>
    </div>
  </section>;
}
