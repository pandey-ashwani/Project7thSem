import React, { useState } from 'react';
import Navbar from '../components/Navbar';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';

const DashboardLayout = ({ children }) => {
  const { user } = useAuth();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);

  const handleToggleSidebar = () => {
    if (window.innerWidth <= 900) {
      setMobileSidebarOpen((prev) => !prev);
    } else {
      setDesktopSidebarCollapsed((prev) => !prev);
    }
  };

  const handleCloseSidebar = () => {
    if (window.innerWidth <= 900) {
      setMobileSidebarOpen(false);
    } else {
      setDesktopSidebarCollapsed(true);
    }
  };

  return (
    <div className={`app-container ${user ? 'app-dashboard' : ''}`}>
      {user && (
        <Sidebar
          isOpen={mobileSidebarOpen}
          isCollapsed={desktopSidebarCollapsed}
          onClose={handleCloseSidebar}
        />
      )}
      <div className="main-content">
        <Navbar onToggleSidebar={handleToggleSidebar} />
        <main className="dashboard-main-scroll">
          {children}
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
