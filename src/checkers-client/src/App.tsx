import { Route, Routes } from "react-router";
import RoomView from "./views/Room/RoomView";
import HomeView from "./views/Home/HomeView";

function App() {
  return (
    <div className="App">
      <Routes>
        <Route path="/" element={<HomeView />} />
        <Route path="/room" element={<RoomView />} />
      </Routes>
    </div>
  );
}

export default App;
