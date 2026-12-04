import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/layout/Layout";
import PlannerPage from "./pages/PlannerPage";
import TripPage from "./pages/TripPage";
import LabPage from "./pages/LabPage";
import VenuesPage from "./pages/VenuesPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import { LocaleProvider } from "./i18n";

export default function App() {
  return <LocaleProvider><Routes><Route element={<Layout/>}>
    <Route index element={<Navigate to="/planner" replace/>}/>
    <Route path="planner" element={<PlannerPage/>}/>
    <Route path="trip" element={<TripPage/>}/>
    <Route path="trip/:id" element={<TripPage/>}/>
    <Route path="venues" element={<VenuesPage/>}/>
    <Route path="lab" element={<LabPage/>}/>
    <Route path="analytics" element={<AnalyticsPage/>}/>
    <Route path="*" element={<Navigate to="/planner" replace/>}/>
  </Route></Routes></LocaleProvider>;
}
