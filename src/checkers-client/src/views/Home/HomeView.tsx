import { FC } from 'react';
import { Link } from 'react-router';
import '@fontsource/pixelify-sans/latin-600.css';
import '@fontsource/press-start-2p/latin-400.css';
import logo from '../../assets/checkers-online.svg';
import styles from './HomeView.module.css';

const HomeView: FC = () => {
    return (
        <main className={styles.container}>
            <div className={styles.content}>
                <h1>
                    <img src={logo} width="752" height="552" alt="Checkers Online" draggable={false} />
                </h1>
                <p>Challenge a friend in real time.</p>
                <Link to="/room" className={styles['play-button']}>Play</Link>
                <nav className={styles.resources} aria-label="Resources">
                    <a href="https://github.com/Emmanuel-Torres/Checkers"
                        target="_blank" rel="noopener noreferrer">
                        GitHub
                    </a>
                    <a href="https://www.emmanueltorreshn.com"
                        target="_blank" rel="noopener noreferrer">
                        Portfolio
                    </a>
                </nav>
            </div>
        </main>
    );
};

export default HomeView;
