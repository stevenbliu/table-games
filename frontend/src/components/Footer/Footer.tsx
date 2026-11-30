// components/Footer/Footer.tsx
import React from 'react';
import { Link } from 'react-router-dom';
import styles from './Footer.module.css';

const Footer: React.FC = () => (
  <footer className={styles.footer}>
    <div className={styles.footerContent}>
      <div className={styles.footerColumns}>
        <div className={styles.footerColumn}>
          <Link to="/rules">Rules</Link>
        </div>
        <div className={styles.footerColumn}>
          <a href="https://github.com/stevenbliu/table-games">Code</a>
        </div>
      </div>
    </div>
  </footer>
);

export default Footer;
