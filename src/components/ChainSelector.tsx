interface ChainSelectorProps {
  selectedChain: string;
  onChainChange: (chain: string) => void;
}

const ChainSelector = ({ selectedChain, onChainChange }: ChainSelectorProps) => {
  return (
    <div style={{
      position: "absolute",
      top: "10px",
      left: "10px",
      zIndex: 1000,
      backgroundColor: "white",
      borderRadius: "6px",
      boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
      padding: "8px"
    }}>
      <select
        value={selectedChain}
        onChange={(e) => onChainChange(e.target.value)}
        style={{
          border: "1px solid #ccc",
          borderRadius: "4px",
          padding: "6px 12px",
          fontSize: "14px",
          backgroundColor: "white",
          cursor: "pointer"
        }}
      >
        <option value="all">全てのシネマ</option>
        <option value="109シネマズ">109シネマズ</option>
        <option value="TOHOシネマズ">TOHOシネマズ</option>
        <option value="MOVIX">MOVIX</option>
        <option value="イオンシネマ">イオンシネマ</option>
      </select>
    </div>
  );
};

export default ChainSelector;