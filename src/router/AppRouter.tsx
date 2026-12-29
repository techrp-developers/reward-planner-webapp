// src/router/AppRouter.jsx
import React, { lazy, Suspense, useEffect } from 'react';
import { preloadServicesHome } from '../modules/services/servicesPreload';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ENABLE_MY_PLAN } from '../modules/fitnessProfile/fitnessProfileData';
import { useAuth } from '../context/AuthContext';
import ScrollToTop from '../components/common/ScrollToTop';
import TopHeader from '../components/layout/TopHeader';
import MegaMenuStrip from '../components/layout/MegaMenuStrip';
import CartDrawer from '../components/cart/CartDrawer';
import AuthModal from '../modules/auth/AuthModal';
import StickyNotesContainer from '../components/stickyNotes/StickyNotesContainer';
import rpLogo from '../assets/rp_logo_crisp.png';
import MobileBottomBar from '../components/layout/MobileBottomBar';

import LoginPage from '../modules/auth/LoginPage';
const SsoCallbackPage = lazy(() => import('../modules/auth/sso/SsoCallbackPage'));
const PersonalGmailLinkedPage = lazy(() => import('../modules/auth/sso/PersonalGmailLinkedPage'));
import CinematicModuleStage from '../modules/stage/CinematicModuleStage';
import DiwaliWelcome from '../components/festive/DiwaliWelcome';
import ChristmasWelcome from '../components/festive/ChristmasWelcome';
import NewYearWelcome from '../components/festive/NewYearWelcome';

const ProductDetailPage = lazy(() => import('../modules/ecommerce/ProductDetailPage'));
const ProductOfferPage = lazy(() => import('../modules/ecommerce/ProductOfferPage'));
const CartPage = lazy(() => import('../modules/ecommerce/CartPage'));
const CheckoutPage = lazy(() => import('../modules/ecommerce/CheckoutPage'));
const ServiceCategoryPage = lazy(() => import('../modules/services/ServiceCategoryPage'));
const ServiceDetailPage = lazy(() => import('../modules/services/ServiceDetailPage'));
const ServiceCartPage = lazy(() => import('../modules/services/ServiceCartPage'));
const ServiceCheckoutPage = lazy(() => import('../modules/services/ServiceCheckoutPage'));
const ServiceOrdersPage = lazy(() => import('../modules/services/ServiceOrdersPage'));
const MutualFundPage = lazy(() => import('../modules/services/MutualFundPage'));
const RewardsWalletPage = lazy(() => import('../modules/wallet/RewardsWalletPage'));
const StepCounterDashboard = lazy(() => import('../modules/stepCounter/StepCounterDashboard'));
const MeasurementsPage = lazy(() => import('../modules/fitnessProfile/MeasurementsPage'));
const MyPlanPage = lazy(() => import('../modules/fitnessProfile/MyPlanPage'));
const ServiceBundlePage = lazy(() => import('../modules/services/ServiceBundlePage'));
const InsuranceQuotePage = lazy(() => import('../modules/services/insurance/InsuranceQuotePageFlow'));
const InsuranceProductsPage = lazy(() => import('../modules/services/insurance/InsuranceProductsPage'));
const BusHomePage = lazy(() => import('../modules/bus/BusHomePage'));
const BusResultsPage = lazy(() => import('../modules/bus/BusResultsPage'));
const BusBookingPage = lazy(() => import('../modules/bus/BusBookingPage'));
const BusConfirmationPage = lazy(() => import('../modules/bus/BusConfirmationPage'));
const ProfilePage = lazy(() => import('../modules/profile/ProfilePage'));
const AllOrdersPage = lazy(() => import('../modules/profile/AllOrdersPage'));
const CleaningRestoration = lazy(() => import('../modules/essential/cleaning&restoration/CleaningRestoration'));
const ShoppingOrdersPage = lazy(() => import('../modules/profile/OrdersModal'));
const BbpsOrdersPage = lazy(() => import('../modules/profile/BbpsOrdersPage'));
const PolicyPage = lazy(() => import('../modules/policies/PolicyPage'));
const CustomerSupportPage = lazy(() => import('../modules/support/CustomerSupportPage'));
const NotificationsPage = lazy(() => import('../modules/notifications/NotificationsPage'));
const GamesHomePage = lazy(() => import('../modules/games/GamesHomePage'));
const QuizGamePage = lazy(() => import('../modules/games/QuizGamePage'));
const SudokuGamePage = lazy(() => import('../modules/games/SudokuGamePage'));
const GamesLeaderboardPage = lazy(() => import('../modules/games/GamesLeaderboardPage'));
const ChatPage = lazy(() => import('../modules/chat/ChatPage'));

const pageLoadingFallback = <div role="status" className="p-8 text-center text-sm text-gray-500">Loading page...</div>;

export const AppRouter = () => {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  useEffect(() => {
    if (isAuthenticated && location.pathname === '/services') preloadServicesHome();
  }, [isAuthenticated, location.pathname]);

  const isPolicyPage = [
    '/terms',
    '/privacy-policy',
    '/shipping-delivery-policy',
    '/refund-cancellation-policy',
    '/support-policy',
  ].includes(location.pathname.toLowerCase()) || location.pathname.toLowerCase().startsWith('/policies/');

  const isStageRoute =
    location.pathname === '/' ||
    location.pathname === '/store' ||
    location.pathname === '/deals' ||
    location.pathname === '/services' ||
    location.pathname === '/bbps';

  const isHomePage = location.pathname === '/';
  const isEventsPage =
    location.pathname.startsWith('/events') ||
    location.pathname === '/my-events' ||
    location.pathname === '/all-events';
  const isWellnessPage =
    location.pathname.startsWith('/wellness') ||
    location.pathname === '/health-wellness';
  const isBenefitsPage =
    location.pathname.startsWith('/benefits') ||
    location.pathname === '/my-benefits';
  const isReportsPage =
    location.pathname.startsWith('/reports');
  const isRewardsPage =
    (location.pathname.startsWith('/rewards') && location.pathname !== '/rewards-wallet') ||
    location.pathname === '/my-rewards';
  const isFixedLayout = isStageRoute || isEventsPage || isWellnessPage || isBenefitsPage || isReportsPage || isRewardsPage;
  const isServicePurchasePage = location.pathname === '/services/cart' || location.pathname === '/services/checkout';

  const isEcommercePage =
    location.pathname.startsWith('/store') ||
    location.pathname.startsWith('/deals') ||
    location.pathname.startsWith('/product');

  const isGamesPage = location.pathname.startsWith('/games');
  const isChatPage = location.pathname.startsWith('/chat');
  // Booking flow renders its own sticky action bar on mobile
  const isBusBookingFlow = location.pathname.startsWith('/bus/trip/');

  // 1. Initial Session Hydration Screen
  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-[#FAF8FF] via-[#F4F5FA] to-[#ECEBFF] p-4 font-['Poppins',sans-serif]">
        <div className="p-6 rounded-3xl bg-white shadow-xl border border-gray-100 flex flex-col items-center space-y-4 animate-fadeIn">
          <img src={rpLogo} alt="Reward Planners" className="h-12 w-auto animate-pulse" />
          <div className="w-6 h-6 border-2 border-[#A654CD] border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  // 2. Unauthenticated Experience: Direct to Login Page (No signup/register options, no header sign in button)
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex flex-col font-['Poppins',sans-serif]">
        <ScrollToTop />
        <Suspense fallback={pageLoadingFallback}>
          <Routes>
            <Route path="/" element={<LoginPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/sso/callback" element={<SsoCallbackPage />} />
            <Route path="/sso/personal-google/linked" element={<PersonalGmailLinkedPage />} />
            <Route path="/terms" element={<PolicyPage policyId="terms" />} />
            <Route path="/terms-and-conditions" element={<PolicyPage policyId="terms" />} />
            <Route path="/terms-conditions" element={<PolicyPage policyId="terms" />} />
            <Route path="/privacy" element={<PolicyPage policyId="privacy" />} />
            <Route path="/privacy-policy" element={<PolicyPage policyId="privacy" />} />
            <Route path="/shipping-delivery-policy" element={<PolicyPage policyId="shipping" />} />
            <Route path="/refund-cancellation-policy" element={<PolicyPage policyId="refund" />} />
            <Route path="/support-policy" element={<PolicyPage policyId="support" />} />
            <Route path="/customer-support" element={<CustomerSupportPage />} />
            <Route path="/support" element={<CustomerSupportPage />} />
            <Route path="/help" element={<CustomerSupportPage />} />
            <Route path="/chat" element={<LoginPage />} />
            <Route path="/chat/:chatId" element={<LoginPage />} />
            <Route path="/policies/:policyId" element={<PolicyPage />} />
            <Route path="/bus" element={<Suspense fallback={<div className="p-8 text-center text-sm text-gray-500">Loading bus booking...</div>}><BusHomePage /></Suspense>} />
            <Route path="/bus/results" element={<Suspense fallback={<div className="p-8 text-center text-sm text-gray-500">Loading trips...</div>}><BusResultsPage /></Suspense>} />
            <Route path="/bus/trip/:tripId" element={<Suspense fallback={<div className="p-8 text-center text-sm text-gray-500">Loading trip details...</div>}><BusBookingPage /></Suspense>} />
            <Route path="/bus/confirmation" element={<Suspense fallback={<div className="p-8 text-center text-sm text-gray-500">Loading confirmation...</div>}><BusConfirmationPage /></Suspense>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        {/* Never shows here: it clears the Christmas welcome's "seen" flags so the next login shows it again.
            Dev only: ?xmas-preview shows the scene without signing in. */}
        <ChristmasWelcome previewOnly />
        {/* Same for the New Year welcome (and its scene preloads here). Dev only: ?ny-preview=advance|new-year|midnight. */}
        <NewYearWelcome previewOnly />
      </div>
    );
  }

  // 3. Authenticated Experience: Full Web App with Home Screen on root
  return (
    <div className={`min-h-screen flex flex-col ${isGamesPage ? 'bg-[#020F28] games-layout no-scrollbar' : isChatPage ? 'h-screen overflow-hidden bg-white' : 'bg-white'} text-[#111827] font-['Plus_Jakarta_Sans',sans-serif] overflow-x-hidden ${isFixedLayout ? 'h-screen overflow-hidden' : ''} ${isServicePurchasePage ? 'lg:h-dvh lg:min-h-0 lg:overflow-hidden' : ''}`}>
      {/* AUTO SCROLL TO TOP ON ALL NAVIGATIONS */}
      <ScrollToTop />

      {/* TWO-TIER FULL-WIDTH HEADER (NO SIGN IN BUTTON) */}
      {!isGamesPage && !isChatPage && <TopHeader />}
      {!isGamesPage && !isChatPage && <MegaMenuStrip />}

      {/* FULL-WIDTH MAIN CONTENT OUTLET */}
      <main className={`flex-1 w-full ${isGamesPage ? 'bg-[#020F28] games-layout no-scrollbar' : isChatPage ? 'h-screen overflow-hidden' : 'bg-white'} overflow-x-hidden ${isFixedLayout ? 'h-[calc(100vh-5rem)] lg:h-[calc(100vh-3.75rem)] overflow-hidden' : ''} ${isServicePurchasePage ? 'lg:min-h-0 lg:overflow-hidden' : ''}`}>
        <Suspense fallback={pageLoadingFallback}>
        {isStageRoute ? (
          <CinematicModuleStage />
        ) : (
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/sso/callback" element={<SsoCallbackPage />} />
            <Route path="/sso/personal-google/linked" element={<PersonalGmailLinkedPage />} />
            <Route path="/rewards" element={<Navigate to="/store" replace />} />
            <Route path="/rewards/*" element={<Navigate to="/store" replace />} />
            <Route path="/my-rewards" element={<Navigate to="/store" replace />} />
            <Route path="/events" element={<Navigate to="/" replace />} />
            <Route path="/events/*" element={<Navigate to="/" replace />} />
            <Route path="/wellness" element={<Navigate to="/step-counter" replace />} />
            <Route path="/benefits" element={<Navigate to="/" replace />} />
            <Route path="/reports" element={<Navigate to="/" replace />} />
            <Route path="/product/:id" element={<ProductDetailPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/navratri" element={<Navigate to="/store" replace />} />
            <Route path="/store/navratri" element={<Navigate to="/store" replace />} />
            <Route path="/store/offers/:contentId" element={<ProductOfferPage />} />
            
            {/* SERVICES FULL SUITE */}
            <Route path="/services/cart" element={<ServiceCartPage />} />
            <Route path="/services/checkout" element={<ServiceCheckoutPage />} />
            <Route path="/services/orders" element={<ServiceOrdersPage />} />
            <Route path="/services/orders/:parentOrderId" element={<ServiceOrdersPage />} />
            <Route path="/services/category/2" element={<InsuranceProductsPage />} />
            <Route path="/services/category/:categoryId" element={<ServiceCategoryPage />} />
            <Route path="/services/detail/:serviceId" element={<ServiceDetailPage />} />
            <Route path="/services/:serviceId" element={<ServiceDetailPage />} />
            <Route path="/services/health-insurance/quote" element={<InsuranceQuotePage key="health" insuranceType="health" />} />
            <Route path="/insurance/quote" element={<InsuranceQuotePage key="health-alias" insuranceType="health" />} />
            <Route path="/services/super-top-up/quote" element={<InsuranceQuotePage key="supertopup" insuranceType="supertopup" />} />
            <Route path="/services/personal-accident/quote" element={<InsuranceQuotePage key="personal-accident" insuranceType="personal_accident" />} />
            <Route path="/insurance/super-top-up/quote" element={<InsuranceQuotePage key="supertopup-alias" insuranceType="supertopup" />} />
            <Route path="/insurance/personal-accident/quote" element={<InsuranceQuotePage key="personal-accident-alias" insuranceType="personal_accident" />} />
            <Route path="/services/mutual-funds" element={<MutualFundPage />} />
            <Route path="/services/bundle/:bundleId" element={<ServiceBundlePage />} />
            <Route path="/insurance" element={<Navigate to="/services/category/2" replace />} />
            <Route path="/tax" element={<Navigate to="/services/category/1" replace />} />

            {/* POLICIES & GOVERNANCE */}
            <Route path="/terms" element={<PolicyPage policyId="terms" />} />
            <Route path="/terms-and-conditions" element={<PolicyPage policyId="terms" />} />
            <Route path="/terms-conditions" element={<PolicyPage policyId="terms" />} />
            <Route path="/privacy" element={<PolicyPage policyId="privacy" />} />
            <Route path="/privacy-policy" element={<PolicyPage policyId="privacy" />} />
            <Route path="/shipping-delivery-policy" element={<PolicyPage policyId="shipping" />} />
            <Route path="/refund-cancellation-policy" element={<PolicyPage policyId="refund" />} />
            <Route path="/support-policy" element={<PolicyPage policyId="support" />} />
            <Route path="/policies/:policyId" element={<PolicyPage />} />

            <Route path="/fitness" element={<Navigate to="/step-counter" replace />} />
            {/* GAMES & CHALLENGES MODULE */}
            <Route path="/games" element={<GamesHomePage />} />
            <Route path="/games/quiz" element={<QuizGamePage />} />
            <Route path="/games/sudoku" element={<SudokuGamePage />} />
            <Route path="/games/leaderboard" element={<GamesLeaderboardPage />} />
            <Route path="/games/quiz/leaderboard" element={<GamesLeaderboardPage defaultTab="quiz" />} />
            <Route path="/games/sudoku/leaderboard" element={<GamesLeaderboardPage defaultTab="sudoku" />} />
            <Route path="/games/*" element={<GamesHomePage />} />

            {/* BUS BOOKING */}
            <Route path="/bus" element={<BusHomePage />} />
            <Route path="/bus/results" element={<BusResultsPage />} />
            <Route path="/bus/trip/:tripId" element={<BusBookingPage />} />
            <Route path="/bus/confirmation" element={<BusConfirmationPage />} />
            <Route path="/bus/*" element={<Navigate to="/bus" replace />} />

            {/* CUSTOMER SUPPORT & HELP DESK */}
            <Route path="/customer-support" element={<CustomerSupportPage />} />
            <Route path="/support" element={<CustomerSupportPage />} />
            <Route path="/help" element={<CustomerSupportPage />} />

            {/* WHATSAPP CHAT MODULE */}
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/chat/:chatId" element={<ChatPage />} />

            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/orders" element={<AllOrdersPage />} />
            <Route path="/orders/shopping" element={<ShoppingOrdersPage />} />
            <Route path="/orders/shopping/:orderId" element={<ShoppingOrdersPage />} />
            <Route path="/orders/bbps" element={<BbpsOrdersPage />} />
            <Route path="/orders/bbps/:transactionId" element={<BbpsOrdersPage />} />
            <Route path="/step-counter" element={<StepCounterDashboard />} />
            <Route path="/measurements" element={<MeasurementsPage />} />
            {/* My Plan route - Temporarily disabled via ENABLE_MY_PLAN flag in src/modules/fitnessProfile/fitnessProfileData.ts */}
            <Route
              path="/my-plan"
              element={ENABLE_MY_PLAN ? <MyPlanPage /> : <Navigate to="/step-counter" replace />}
            />
            <Route path="/rewards-wallet" element={<RewardsWalletPage />} />
            <Route path="/wallet" element={<Navigate to="/rewards-wallet" replace />} />
            <Route path="/essentials/cleaning-restoration/*" element={<CleaningRestoration />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/birthdays" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
        </Suspense>
      </main>

      {/* SLIDE-OVER RIGHT CART DRAWER */}
      <CartDrawer />

      {/* AUTHENTICATION & TERMS MODAL */}
      <AuthModal />

      {/* FESTIVE WELCOME (once per login, self-retiring after the season) */}
      <DiwaliWelcome />
      <ChristmasWelcome />
      <NewYearWelcome />

      {/* GLOBAL DRAGGABLE STICKY NOTES (PERSISTENT ACROSS ALL PAGES) */}
      <StickyNotesContainer />


      {!isGamesPage && !isChatPage && !isBusBookingFlow && <MobileBottomBar />}
    </div>
  );
};

export default AppRouter;
