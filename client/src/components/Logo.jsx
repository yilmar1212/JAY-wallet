// Billetera de JAY-wallet (decorativa: el nombre siempre va en texto al lado)
function Logo({ tamano = 40 }) {
  return (
    <svg className="logo" width={tamano} height={tamano} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <rect width="48" height="48" rx="11" fill="#FFF7ED" />
      <path d="M12 15 31 8.5l3 6.5" fill="#EDE6D6" stroke="#6B4A2B" strokeWidth="2" strokeLinejoin="round" />
      <rect x="7" y="15" width="34" height="25" rx="5" fill="#C8A27A" stroke="#6B4A2B" strokeWidth="2" />
      <rect x="29" y="22.5" width="12" height="9" rx="3" fill="#B08560" stroke="#6B4A2B" strokeWidth="2" />
      <circle cx="33.5" cy="27" r="1.6" fill="#6B4A2B" />
    </svg>
  );
}

export default Logo;
