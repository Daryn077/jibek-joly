import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/layout/Layout";
import HomePage from "./pages/HomePage";
import ExplorePage from "./pages/ExplorePage";
import PlannerPage from "./pages/PlannerPage";
import TripPage from "./pages/TripPage";
import { Loading } from "./components/Shared";

const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage"));
const CityPage = lazy(() => import("./pages/CityPage"));
export default function App() {
  return <Suspense fallback={<div className="shell section"><Loading/></div>}><Routes><Route element={<Layout/>}>
    <Route index element={<HomePage/>}/>
    <Route path="city" element={<CityPage/>}/>
    <Route path="city/trip" element={<TripPage city/>}/>
    <Route path="city/trip/:id" element={<TripPage city/>}/>
    <Route path="planner" element={<PlannerPage/>}/>
    <Route path="explore" element={<ExplorePage/>}/>
    <Route path="trip" element={<TripPage/>}/>
    <Route path="trip/:id" element={<TripPage/>}/>
    <Route path="analytics" element={<AnalyticsPage/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Route></Routes></Suspense>;
}
