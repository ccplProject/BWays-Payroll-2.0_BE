import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity('CNFREPORTH')
export class CNFREPORTH {
    @PrimaryColumn({ type: 'int' })
    REPORT_CODE: number;

    @Column({ type: 'int' })
    SR_NO: number;

    @PrimaryColumn({ type: 'int' })
    CODE: number;

    @Column({ type: 'int' })
    MODULE_NO: number;

    @Column({ type: 'nvarchar', length: 100 })
    NAME: string;

    @Column({ type: 'int', nullable: true, default: 1 })
    AC_TYPE: number;

    @Column({ type: 'nvarchar', length: 100, nullable: true })
    TYPE: string;

    @Column({ type: 'int', nullable: true })
    SUB_TYPE: number;

    @Column({ type: 'nvarchar', length: 20, nullable: true, default: 'BWAYSSTD' })
    SEGMENT: string;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYSADD_DATETIME: string;

    @Column({ type: 'nvarchar', length: 10, nullable: true })
    SYSADD_LOGIN: string;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYSCHNG_DATETIME: string;

    @Column({ type: 'nvarchar', length: 10, nullable: true })
    SYSCHNG_LOGIN: string;

    @Column({ type: 'int', default: 0 })
    STATUS_CODE: number;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYS_DATE: string;

    @Column({ type: 'nvarchar', length: 100, nullable: true })
    USER_NAME: string;
}

