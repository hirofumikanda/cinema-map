interface LegendProps {
  selectedChain: string;
}

const Legend = ({ selectedChain }: LegendProps) => {
  const legendItems = [
    { chain: "109シネマズ", color: "rgb(255, 0, 0)", variants: ["109"], image: "/cinema-map/img/109.png" },
    { chain: "TOHOシネマズ", color: "rgb(0, 128, 0)", variants: ["TOHO", "Toho"], image: "/cinema-map/img/toho.png" },
    { chain: "MOVIX", color: "rgb(0, 128, 0)", variants: ["MOVIX", "ムービックス"], image: "/cinema-map/img/smt.png" },
    { chain: "イオンシネマ", color: "rgb(0, 128, 0)", variants: ["イオン"], image: "/cinema-map/img/aeon.png" },
  ];

  // 選択されたチェーンがある場合は、そのチェーンのみ表示
  const filteredItems = selectedChain === "all" ? legendItems : legendItems.filter(item => item.chain === selectedChain);

  return (
    <div style={{
      position: "absolute",
      bottom: "10px",
      left: "10px",
      zIndex: 1000,
      backgroundColor: "white",
      borderRadius: "6px",
      boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
      padding: "12px",
      minWidth: "100px"
    }}>
      <h4 style={{
        margin: "0 0 8px 0",
        fontSize: "14px",
        fontWeight: "bold",
        color: "#333"
      }}>
        凡例
      </h4>
      {filteredItems.map((item) => (
        <div key={item.chain} style={{
          display: "flex",
          alignItems: "center",
          marginBottom: "6px",
          fontSize: "12px"
        }}>
          <img 
            src={item.image} 
            alt={item.chain}
            style={{
              width: "24px",
              height: "24px",
              marginRight: "8px",
              objectFit: "contain"
            }}
            onError={(e) => {
              // 画像が読み込めない場合は色付きの四角形にフォールバック
              const target = e.target as HTMLImageElement;
              target.style.display = 'none';
              const fallbackDiv = document.createElement('div');
              fallbackDiv.style.width = '24px';
              fallbackDiv.style.height = '24px';
              fallbackDiv.style.backgroundColor = item.color;
              fallbackDiv.style.borderRadius = '3px';
              fallbackDiv.style.marginRight = '8px';
              fallbackDiv.style.border = '1px solid #ddd';
              target.parentNode?.insertBefore(fallbackDiv, target);
            }}
          />
          <div>
            <div style={{ fontWeight: "500", color: "#333" }}>{item.chain}</div>
          </div>
        </div>
      ))}
    </div>
  );
};

export default Legend;