import { Entity, Column, PrimaryGeneratedColumn } from 'typeorm';

@Entity('TRNMATERIALREQH')
export class TRNMATERIALREQH {
    @PrimaryGeneratedColumn('increment', { type: 'bigint' })
    REQ_NO: string;

    @Column({ type: 'int', default: 115 })
    TRAN_TYPE: number;

    @Column({ type: 'int', default: 11 })
    TRAN_SUBTYPE: number;

    @Column({ type: 'varchar', length: 8, nullable: true })
    TRAN_DATE: string;

    @Column({ type: 'int' })
    EMP_NO: number;

    @Column({ type: 'nvarchar', length: 200, nullable: true })
    REMARK: string;

    @Column({ type: 'int', default: 21 })
    STATUS_CODE: number;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYSADD_DATETIME: string;

    @Column({ type: 'nvarchar', length: 10, nullable: true })
    SYSADD_LOGIN: string;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYSCHNG_DATETIME: string;

    @Column({ type: 'nvarchar', length: 10, nullable: true })
    SYSCHNG_LOGIN: string;

    @Column({ type: 'varchar', length: 16, nullable: true })
    SYSAPR_DATETIME: string;

    @Column({ type: 'nvarchar', length: 10, nullable: true })
    SYSAPR_LOGIN: string;
}

