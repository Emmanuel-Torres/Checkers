import { FC } from 'react';
import { Link } from 'react-router';
import { useLanguage } from '../../i18n/LanguageProvider';
import LanguageToggle from '../../components/ui/language-toggle/LanguageToggle';
import logo from '../../assets/checkers-online.svg';
import styles from './HomeView.module.css';

const HomeView: FC = () => {
    const { t } = useLanguage();
    return (
        <main className={styles.container}>
            <LanguageToggle />
            <div className={styles.content}>
                <h1>
                    <img src={logo} width="752" height="552" alt="Checkers Online" draggable={false} />
                </h1>
                <p>{t.tagline}</p>
                <Link to="/room" className={styles['play-button']}>{t.play}</Link>
                <nav className={styles.resources} aria-label={t.resources}>
                    <a href="https://github.com/Emmanuel-Torres/Checkers"
                        target="_blank" rel="noopener noreferrer">
                        GitHub
                    </a>
                    <a href="https://www.emmanueltorreshn.com"
                        target="_blank" rel="noopener noreferrer">
                        {t.portfolio}
                    </a>
                </nav>
            </div>
        </main>
    );
};

export default HomeView;
