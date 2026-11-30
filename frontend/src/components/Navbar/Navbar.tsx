import { Link, NavLink } from 'react-router-dom';
import styles from './Navbar.module.css';
import { PieceIcon } from '../../features/game/catan/icons';
import React, { useEffect, useState, useRef } from 'react';
import { useAppDispatch } from '../../app/hooks';
import { RootState } from '@/app/store';
import { logout } from '../../features/auth/authSlice';
import { useSelector } from 'react-redux';

const Navbar: React.FC = () => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const dispatch = useAppDispatch();
  const username = useSelector((state: RootState) => state.auth.username);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <nav className={styles.navbar}>
      <div className={styles.logo}><Link to="/"><PieceIcon kind="settlement" color="#ffd873" size={28} />GameHub</Link></div>
      <div className={styles.navLinks}>
        <NavLink to="/" end className={styles.navLink}>Home</NavLink>
        <NavLink to="/lobby" className={styles.navLink}>Lobby</NavLink>
        <NavLink to="/rules" className={styles.navLink}>Rules</NavLink>
      </div>
      <div className={styles.authSection}>
        <div className={styles.userInfoContainer} ref={dropdownRef}>
          <button
            type="button"
            className={styles.userInfo}
            aria-expanded={isDropdownOpen}
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          >
            <span className={styles.userType}>
              {username}
              <span
                className={`${styles.dropdownArrow} ${isDropdownOpen ? styles.rotated : ''}`}
              >
                ▼
              </span>
            </span>
          </button>

          {isDropdownOpen && (
            <div className={styles.dropdownMenu}>
              <button className={styles.dropdownItem} onClick={() => dispatch(logout())}>
                <i className="fas fa-sign-out-alt"></i> Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
