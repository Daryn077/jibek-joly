import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/layout/Layout";
import PlannerPage from "./pages/PlannerPage";
import TripPage from "./pages/TripPage";
import AnalyticsPage from "./pages/AnalyticsPage";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<PlannerPage />} />
        <Route path="trip" element={<TripPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
